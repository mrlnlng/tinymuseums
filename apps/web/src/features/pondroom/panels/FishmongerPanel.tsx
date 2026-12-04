'use client'

import { useEffect, useState } from 'react'
import { useSound } from '@/features/sound/components/SoundProvider'
import { refreshWalletNow } from '@/features/economy'
import { assetUrl } from '@/shared/lib/assets'
import { buyPondNet } from '../../pondgame/lib/api'
import { POND_NET_COST } from '../../pondgame/lib/tables'
import { buyPondBait, fetchPondState, type PondStateView } from '../lib/pond-api'
import {
  ODDS_BAIT,
  POND_BAIT,
  POND_PITY_CERTAIN,
  POND_PITY_SOFT,
  POND_WAGER_DAILY_CAP,
  TIERS,
  VARIANT_ODDS,
  fishArt,
  formatInteger,
  formatPercent,
  variantLabel,
  type PondBaitId,
  type PondShopBaitId,
} from '../lib/pond-format'
import { setPondState } from '../lib/pond-state'
import { usePondState } from '../lib/use-pond-state'

type Tab = 'bait' | 'odds'

const TABS: { id: Tab; label: string }[] = [
  { id: 'bait', label: 'Bait' },
  { id: 'odds', label: 'Fishing odds' },
]

type Tone = 'ok' | 'warn'

function BaitShop() {
  const snapshot = usePondState()
  const { play } = useSound()
  const [busy, setBusy] = useState<PondShopBaitId | null>(null)
  const [netBusy, setNetBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: Tone; text: string } | null>(null)
  const stamps = snapshot.state?.stamps ?? 0
  // pond-api predates the net, so read the new field without widening its shared type here.
  const netOwned = Boolean((snapshot.state as (PondStateView & { ownsNet?: boolean }) | null)?.ownsNet)
  const netShort = snapshot.isMember && snapshot.state !== null && stamps < POND_NET_COST

  async function buy(bait: PondShopBaitId, price: number, pack: number): Promise<void> {
    if (busy !== null) return
    setBusy(bait)
    setNotice(null)
    const result = await buyPondBait(bait)
    setBusy(null)
    if (!result.ok) {
      play('error')
      if (result.status === 401 || result.error === 'signed_out') {
        setNotice({ tone: 'warn', text: 'Sign in to buy bait. Guests fish with the free worm.' })
      } else if (result.error === 'insufficient') {
        setNotice({
          tone: 'warn',
          text: `Not enough stamps — that pack costs ${formatInteger(price)} and you have ${formatInteger(stamps)}.`,
        })
      } else {
        setNotice({ tone: 'warn', text: 'The fishmonger could not wrap that up just now.' })
      }
      return
    }
    play('purchase')
    setPondState(result.value)
    setNotice({
      tone: 'ok',
      text: `Bought ${pack} ${bait}${pack === 1 ? '' : 's'} for ${formatInteger(price)} ${price === 1 ? 'stamp' : 'stamps'}.`,
    })
    void refreshWalletNow()
  }

  async function buyNet(): Promise<void> {
    if (netBusy || busy !== null) return
    setNetBusy(true)
    setNotice(null)
    const result = await buyPondNet()
    setNetBusy(false)
    if (!result.ok) {
      play('error')
      if (result.status === 401 || result.error === 'signed_out') {
        setNotice({ tone: 'warn', text: 'Sign in to buy the fishing net.' })
      } else if (result.status === 402 || result.error === 'insufficient') {
        setNotice({
          tone: 'warn',
          text: `Not enough stamps — the net costs ${formatInteger(POND_NET_COST)} and you have ${formatInteger(stamps)}.`,
        })
      } else if (result.status === 409 || result.error === 'owned') {
        setNotice({ tone: 'ok', text: 'You already own the fishing net.' })
        void fetchPondState().then((next) => {
          if (next.ok) setPondState(next.value)
        })
      } else {
        setNotice({ tone: 'warn', text: 'The fishmonger could not find the net just now.' })
      }
      return
    }
    play('purchase')
    setPondState(result.value)
    setNotice({ tone: 'ok', text: `Bought the fishing net for ${formatInteger(POND_NET_COST)} stamps.` })
    void refreshWalletNow()
  }

  return (
    <div className="pond-room-shop">
      {!snapshot.isMember ? (
        <p className="pond-room-note">Sign in to buy bait and the fishing net, and keep your stamps between visits.</p>
      ) : null}
      {notice ? (
        <p className={`pond-room-notice is-${notice.tone}`} role="status">
          {notice.text}
        </p>
      ) : null}
      <article className="pond-room-bait is-free">
        <span className="pond-room-bait-emoji" aria-hidden="true">🪱</span>
        <div className="pond-room-bait-info">
          <h3 className="pond-room-bait-name">Worm</h3>
          <p className="pond-room-bait-favours">Any fish might bite</p>
          <p className="pond-room-bait-meta">Always free · never runs out</p>
        </div>
        <span className="pond-room-bait-free">Free</span>
      </article>
      <article className={`pond-room-bait is-net${netShort ? ' is-short' : ''}${netOwned ? ' is-owned' : ''}`}>
        <span className="pond-room-bait-emoji is-net" aria-hidden="true">
          <img src={assetUrl('pond/net', { density: 2 })} alt="" draggable={false} />
        </span>
        <div className="pond-room-bait-info">
          <h3 className="pond-room-bait-name">Fishing net</h3>
          <p className="pond-room-bait-favours">Scoop the small fish that swim along the bank</p>
          <p className="pond-room-bait-meta">
            One-time buy · {formatInteger(POND_NET_COST)} stamps · {netOwned ? 'Owned' : 'A gentler way to fish'}
          </p>
        </div>
        {netOwned ? (
          <span className="pond-room-bait-owned">Owned</span>
        ) : (
          <button
            type="button"
            className="pond-room-button pond-room-bait-buy"
            onClick={() => void buyNet()}
            disabled={!snapshot.isMember || netBusy || busy !== null || netShort}
            title={!snapshot.isMember ? 'Sign in to buy the net' : netShort ? 'You need more stamps for the net' : undefined}
          >
            {netBusy ? 'Buying…' : netShort ? `Need ${formatInteger(POND_NET_COST - stamps)} more` : 'Buy'}
          </button>
        )}
      </article>
      {POND_BAIT.map((bait) => {
        const owned = snapshot.state?.bait[bait.id] ?? 0
        const short = snapshot.isMember && snapshot.state !== null && stamps < bait.price
        return (
          <article className={`pond-room-bait${short ? ' is-short' : ''}`} key={bait.id}>
            <span className="pond-room-bait-emoji" aria-hidden="true">
              {bait.emoji}
            </span>
            <div className="pond-room-bait-info">
              <h3 className="pond-room-bait-name">{bait.name}</h3>
              <p className="pond-room-bait-favours">{bait.favours}</p>
              <p className="pond-room-bait-meta">
                Pack of {bait.pack} · {formatInteger(bait.price)} stamps · <strong>{owned}</strong> owned
              </p>
            </div>
            <button
              type="button"
              className="pond-room-button pond-room-bait-buy"
              onClick={() => void buy(bait.id, bait.price, bait.pack)}
              disabled={!snapshot.isMember || busy !== null || short}
              title={!snapshot.isMember ? 'Sign in to buy bait' : short ? 'You need more stamps for this pack' : undefined}
            >
              {busy === bait.id ? 'Buying…' : short ? `Need ${formatInteger(bait.price - stamps)} more` : 'Buy'}
            </button>
          </article>
        )
      })}
      <p className="pond-room-fineprint">
        Packs go straight into your bait tin. Stamps come from catches and the rest of the museum, never from the shop.
      </p>
    </div>
  )
}

function Odds() {
  const snapshot = usePondState()
  const { play } = useSound()
  const [bait, setBait] = useState<PondBaitId>('worm')
  const [view, setView] = useState<PondStateView | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')

  useEffect(() => {
    if (!snapshot.isMember) {
      setView(null)
      setStatus('idle')
      return
    }
    let live = true
    setView(null)
    setStatus('loading')
    void fetchPondState(bait).then((result) => {
      if (!live) return
      if (result.ok) {
        setView(result.value)
        setStatus('ready')
      } else {
        setStatus('error')
      }
    })
    return () => {
      live = false
    }
  }, [bait, snapshot.isMember])

  const moon = view?.moon ?? snapshot.state?.moon ?? 'other'
  const pity = view?.pity ?? snapshot.state?.pity ?? 0
  const wagered = view?.wageredToday ?? snapshot.state?.wageredToday ?? 0
  const lucky = view?.lucky ?? snapshot.state?.lucky ?? 0
  const tiers = view?.odds.tiers ?? null
  const pityPercent = Math.min(100, Math.round((pity / POND_PITY_CERTAIN) * 100))
  const wagerPercent = Math.min(100, Math.round((wagered / POND_WAGER_DAILY_CAP) * 100))

  return (
    <div className="pond-room-odds">
      <div className="pond-room-odds-head">
        <span className="pond-room-odds-title">Tier odds</span>
        <div className="pond-room-odds-baits" role="group" aria-label="Bait for odds">
          {ODDS_BAIT.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`pond-room-odds-bait${bait === entry.id ? ' is-active' : ''}`}
              aria-pressed={bait === entry.id}
              onClick={() => {
                play('select')
                setBait(entry.id)
              }}
            >
              {entry.name}
            </button>
          ))}
        </div>
      </div>

      {!snapshot.isMember ? (
        <p className="pond-room-note">Sign in to see the live tier odds for the bait in your tin.</p>
      ) : null}
      {status === 'loading' && snapshot.isMember ? <p className="pond-room-empty">Reading the water…</p> : null}
      {status === 'error' ? (
        <p className="pond-room-notice is-warn" role="status">
          The odds could not be fetched just now.
        </p>
      ) : null}

      {tiers ? (
        <div className="pond-room-tier-grid">
          {TIERS.map((tier) => (
            <div className={`pond-room-tier is-${tier}`} key={tier}>
              <span className="pond-room-tier-name">{variantLabel(tier)}</span>
              <strong className="pond-room-tier-value">{formatPercent(tiers[tier])}</strong>
            </div>
          ))}
        </div>
      ) : null}

      <section className="pond-room-odds-section" aria-labelledby="pond-room-variants-title">
        <h3 id="pond-room-variants-title" className="pond-room-odds-heading">
          Grades
        </h3>
        <ul className="pond-room-variant-list">
          {VARIANT_ODDS.map((variant) => {
            const fullMoon = variant.id === 'moonlit' && moon === 'full'
            const oneIn = fullMoon ? variant.fullMoonOdds : variant.odds
            return (
              <li className="pond-room-variant-row" key={variant.id}>
                <span className={`pond-room-variant-swatch pond-variant--${variant.id}`}>
                  <img src={fishArt('star-snapper', variant.id)} alt="" width={28} height={28} loading="lazy" />
                </span>
                <span className="pond-room-variant-name">{variant.label}</span>
                <span className="pond-room-variant-odds">1 in {formatInteger(oneIn)}</span>
                <span className="pond-room-variant-note">
                  {variant.id === 'moonlit'
                    ? fullMoon
                      ? 'Full moon today'
                      : '1 in 150 on full-moon days'
                    : `×${variant.multiplier} stamps`}
                </span>
              </li>
            )
          })}
        </ul>
        <p className="pond-room-fineprint">
          {moon === 'full' ? 'The moon is full — Masterpieces are four times likelier today.' : 'The moon is not full today.'}
          {lucky > 0 ? ` A lucky charm triples every grade chance for ${lucky} more cast${lucky === 1 ? '' : 's'}.` : ''}
        </p>
      </section>

      <section className="pond-room-odds-section" aria-labelledby="pond-room-pity-title">
        <h3 id="pond-room-pity-title" className="pond-room-odds-heading">
          Legendary pity
        </h3>
        <p className="pond-room-odds-copy">
          A legendary is guaranteed by your {POND_PITY_CERTAIN}th cast without one. You are at{' '}
          <strong>{pity}</strong>. From cast {POND_PITY_SOFT} the chance grows with every cast.
        </p>
        <div
          className="pond-room-meter"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={POND_PITY_CERTAIN}
          aria-valuenow={Math.min(POND_PITY_CERTAIN, pity)}
          aria-label="Casts since the last legendary"
        >
          <span style={{ width: `${pityPercent}%` }} />
        </div>
        {pity >= POND_PITY_CERTAIN ? (
          <p className="pond-room-notice is-ok">Your next cast is guaranteed a legendary.</p>
        ) : null}
      </section>

      <section className="pond-room-odds-section" aria-labelledby="pond-room-wager-title">
        <h3 id="pond-room-wager-title" className="pond-room-odds-heading">
          Daily wager cap
        </h3>
        <p className="pond-room-odds-copy">
          {snapshot.isMember
            ? `${formatInteger(wagered)} of ${POND_WAGER_DAILY_CAP} stamps staked today (UTC).`
            : `Members can stake up to ${POND_WAGER_DAILY_CAP} stamps a day.`}
        </p>
        <div
          className="pond-room-meter is-wager"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={POND_WAGER_DAILY_CAP}
          aria-valuenow={Math.min(POND_WAGER_DAILY_CAP, wagered)}
          aria-label="Stamps wagered today"
        >
          <span style={{ width: `${wagerPercent}%` }} />
        </div>
      </section>
    </div>
  )
}

export default function FishmongerPanel() {
  const { play } = useSound()
  const [tab, setTab] = useState<Tab>('bait')

  return (
    <div className="pond-room-fishmonger">
      <div className="pond-room-tabs" role="tablist" aria-label="Fishmonger">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            className={`pond-room-tab${tab === entry.id ? ' is-active' : ''}`}
            onClick={() => {
              play('select')
              setTab(entry.id)
            }}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {tab === 'bait' ? <BaitShop /> : null}
      {tab === 'odds' ? <Odds /> : null}
    </div>
  )
}
