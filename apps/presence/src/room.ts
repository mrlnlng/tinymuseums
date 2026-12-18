import { DurableObject } from 'cloudflare:workers'
import { PROTOCOL_VERSION, ROOM_CAPACITY, VISIT_PASS_TTL_MS, WIN_RECEIPT_TTL_MS, parseClientMessage, signPass, signWin, verifyTicket, type ServerMessage } from '@tiny/core/presence/wire'
import { SWEEP_MS, admitted, farewell, holdsOf, newAttachment, onMessage, peerOf, roomFull, rpsRoundKey, stale, tooManyWaiting, type Attachment, type Send } from './room-logic.ts'

export interface Env {
  ROOM: DurableObjectNamespace<Room>
  PRESENCE_SECRET: string
  ALLOWED_ORIGINS: string
}

const attachmentOf = (socket: WebSocket) => socket.deserializeAttachment() as Attachment

const sendTo = (socket: WebSocket, message: ServerMessage | string) => {
  try {
    socket.send(typeof message === 'string' ? message : JSON.stringify(message))
  } catch {}
}

/** One room instance. Uses the Hibernation API, so an idle room is not billed. */
export class Room extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const room = request.headers.get('X-Room') ?? ''
    const ip = request.headers.get('CF-Connecting-IP') ?? ''
    const [client, server] = Object.values(new WebSocketPair())
    const everyone = this.inRoom().map(attachmentOf)
    const full = roomFull(everyone, ROOM_CAPACITY)
    if (full || tooManyWaiting(everyone, ip)) {
      server.accept()
      // Only a truly full room sends 'full', which moves the client to the next instance; a busy
      // address (shared wifi) just retries this one instead of splitting off alone.
      if (full) sendTo(server, { t: 'full' })
      server.close(1013, full ? 'full' : 'busy')
      return new Response(null, { status: 101, webSocket: client })
    }
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment(newAttachment(room, Date.now(), ip, request.headers.get('X-Native') === '1'))
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + SWEEP_MS)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const attachment = attachmentOf(socket)
    if (attachment.gone) return
    const message = parseClientMessage(typeof data === 'string' ? data : null)

    if (!attachment.pid) {
      const ticket = message?.t === 'hello' && message.v === PROTOCOL_VERSION ? await verifyTicket(message.ticket, this.env.PRESENCE_SECRET) : null
      // A native ticket admits once: its pid is kept (in storage, which outlives hibernation) until it expires.
      const spentKey = ticket?.kind === 'native' ? `native:${ticket.pid}` : null
      const spent = spentKey !== null && (await this.ctx.storage.get(spentKey)) !== undefined
      const admittedAs = admitted(attachment, ticket, spent)
      if (admittedAs && spentKey && ticket) await this.ctx.storage.put(spentKey, ticket.exp)
      if (!admittedAs) {
        // Only the reason and size, never the ticket: Workers Logs then say why a visitor was turned away.
        const why = !message ? 'unreadable' : message.t !== 'hello' ? 'not-hello' : message.v !== PROTOCOL_VERSION ? 'version' : !ticket ? 'bad-ticket' : 'wrong-room'
        console.warn('[presence] denied', { room: attachment.room, why, bytes: typeof data === 'string' ? data.length : data.byteLength })
        sendTo(socket, { t: 'denied' })
        this.close(socket, attachment, 1008, 'denied')
        return
      }
      // Checked after the await above and before anything else awaits, so two tickets verified
      // at once cannot both take the last place. A reconnecting tab replaces its own place.
      const elsewhere = this.others(socket).map(attachmentOf).filter((other) => other.pid !== admittedAs.pid)
      if (roomFull(elsewhere, ROOM_CAPACITY)) {
        sendTo(socket, { t: 'full' })
        this.close(socket, attachment, 1013, 'full')
        return
      }
      // The same tab reconnecting: the new socket takes over, holds and all, without a leave.
      const holds = new Set(admittedAs.holds)
      for (const twin of this.others(socket)) {
        const old = attachmentOf(twin)
        if (old.pid !== admittedAs.pid || old.gone) continue
        for (const item of old.holds) holds.add(item)
        twin.serializeAttachment({ ...old, gone: true, holds: [] })
        try {
          twin.close(4001, 'replaced')
        } catch {}
      }
      const joined = { ...admittedAs, holds: [...holds], heardAt: Date.now() }
      socket.serializeAttachment(joined)
      const others = this.others(socket).map(attachmentOf)
      const peers = others.map(peerOf).filter((peer) => peer !== null)
      sendTo(socket, { t: 'welcome', pid: joined.pid!, peers, holds: holdsOf([...others, joined]) })
      return
    }

    const outcome = onMessage(attachment, message, Date.now(), this.others(socket).map(attachmentOf))
    socket.serializeAttachment(outcome.attachment)
    const peerSocket = (pid: string) => this.others(socket).find((other) => attachmentOf(other).pid === pid)
    if (outcome.peer) peerSocket(outcome.peer.pid!)?.serializeAttachment(outcome.peer)
    for (const send of [outcome.send, ...(outcome.also ?? [])] as (Send | undefined)[]) {
      if (!send) continue
      const { to } = send
      let reply = send.message
      // A won round's result carries the room's signed receipt, so the winner's page can claim the stamps.
      if (reply.t === 'rps' && reply.ev === 'result' && reply.outcome === 'win' && outcome.attachment.rps) {
        const win = await signWin({ round: rpsRoundKey(outcome.attachment.rps), exp: Date.now() + WIN_RECEIPT_TTL_MS }, this.env.PRESENCE_SECRET)
        reply = { ...reply, win }
      }
      if (to === 'self') sendTo(socket, reply)
      else if (to === 'pid') {
        const pid = send.pid
        // A yes to a visit carries a pass into the answerer's room, signed here since signing awaits.
        if (reply.t === 'answered' && reply.yes && reply.home) {
          const pass = await signPass({ room: reply.home, exp: Date.now() + VISIT_PASS_TTL_MS }, this.env.PRESENCE_SECRET)
          const target = peerSocket(pid)
          if (target) sendTo(target, { ...reply, pass })
        } else {
          const target = peerSocket(pid)
          if (target) sendTo(target, reply)
        }
      } else this.broadcast(reply, to === 'others' ? socket : null)
    }
    if (outcome.close) this.close(socket, outcome.attachment, outcome.close.code, outcome.close.reason)
  }

  async webSocketClose(socket: WebSocket, code = 1000, reason = ''): Promise<void> {
    // Complete the close handshake so browsers can reconnect without waiting for
    // their CLOSING timeout. Reserved failure codes cannot be sent on the wire.
    const reply = code >= 1000 && code <= 4999 && ![1004, 1005, 1006, 1015].includes(code) ? code : 1000
    this.close(socket, attachmentOf(socket), reply, reason)
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    this.close(socket, attachmentOf(socket))
  }

  /** Every 10 s while anyone is connected: closes ghosts and sockets that never said hello. */
  async alarm(): Promise<void> {
    const now = Date.now()
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = attachmentOf(socket)
      if (!attachment.gone && stale(attachment, now)) this.close(socket, attachment, 1001, 'gone quiet')
    }
    // Spent native tickets are kept only until they would have expired anyway.
    const spent = await this.ctx.storage.list<number>({ prefix: 'native:' })
    const expired = [...spent].filter(([, exp]) => exp <= now).map(([key]) => key)
    if (expired.length > 0) await this.ctx.storage.delete(expired)
    if (this.ctx.getWebSockets().some((socket) => !attachmentOf(socket).gone) || spent.size > expired.length) await this.ctx.storage.setAlarm(now + SWEEP_MS)
  }

  private inRoom(): WebSocket[] {
    return this.ctx.getWebSockets().filter((socket) => !attachmentOf(socket).gone)
  }

  private others(socket: WebSocket): WebSocket[] {
    return this.inRoom().filter((other) => other !== socket)
  }

  private broadcast(message: ServerMessage, except: WebSocket | null): void {
    const text = JSON.stringify(message)
    for (const socket of this.inRoom()) if (socket !== except && attachmentOf(socket).pid) sendTo(socket, text)
  }

  /** Marks the socket gone first, so whichever close path runs second announces nothing. */
  private close(socket: WebSocket, attachment: Attachment, code?: number, reason?: string): void {
    if (attachment.gone) return
    try {
      socket.serializeAttachment({ ...attachment, gone: true })
    } catch {}
    if (code !== undefined) {
      try {
        socket.close(code, reason)
      } catch {}
    }
    for (const message of farewell(attachment)) this.broadcast(message, socket)
  }
}
