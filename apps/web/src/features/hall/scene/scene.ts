import * as THREE from 'three'
import type { ViewArt } from '@/features/rooms/hall/opening'
import type { HallPieceDto, StableHallSliceDto } from '@tiny/core'
import { disposeDisplayTexture, loadDisplayTexture, prefersAvif, type Assets } from './assets'
import { FIRST_PAINTING_MARK } from '@/shared/lib/vitals-marks'
import { CONFIG } from './config'
import { doorsOf } from '@/features/rooms/doors'
import { computeLayout, hallDoorSpan, type HallLayout } from './layout'
import { createPedestal, type Pedestal, type PedestalVoice } from './pedestal'
import { pickPainted } from './hit'
import { placeholderTexture } from './placeholder'
import { createHiddenCoin, type HiddenCoin } from './coin'
import { createPaintingLight, disposeSpotlights, type PaintingLight } from './spotlight'
import { disposeGroundShadows, groundShadow } from './shadow'

interface SlotRuntime {
  index: number
  piece: HallPieceDto
  status: 'idle' | 'loading' | 'ready' | 'error'
  texture?: THREE.Texture
  startedAt?: number
  readyAt?: number
  inRangeAt?: number
  attempts?: number
  retryAt?: number
}

const MAX_TEXTURE_ATTEMPTS = 4
const CROSSFADE_MS = 300
const MAX_CONCURRENT_LOADS = 2

function retryDelayMs(attempts: number): number {
  return Math.min(8000, 500 * 2 ** attempts)
}

function markFirstPainting(): void {
  if (performance.getEntriesByName(FIRST_PAINTING_MARK).length === 0) performance.mark(FIRST_PAINTING_MARK)
}

/** The hall's doors past the entrance, which its paintings make room for. */
function hallDoorSpans() {
  return doorsOf('hall').map(hallDoorSpan)
}

function wallSize(piece: HallPieceDto): { width: number; height: number } {
  const scale = CONFIG.piece.scale
  return { width: piece.canvas.w * scale, height: piece.canvas.h * scale }
}

export interface MountedDisplay {
  index: number
  display: HallPieceDto
  group: THREE.Group
  mesh: THREE.Mesh
  light: PaintingLight
  centerX: number
  width: number
  height: number
  plaqueY: number
  titleY: number
  showsPlaceholder: boolean
  fade?: { mesh: THREE.Mesh; startedAt: number }
}

export interface PieceHit {
  mounted: MountedDisplay
  pieceId: string
}

export class HallScene {
  layout: HallLayout = computeLayout([], false, hallDoorSpans())
  epochId = 0
  nextIndex: number | null = 0
  totalSlots = 0

  private slots = new Map<number, SlotRuntime>()
  /** Withdrawn slots' wall widths: they keep their place, with nothing drawn or tappable. */
  private withdrawn = new Map<number, number>()
  private mounted = new Map<number, MountedDisplay>()
  private inFlight = 0
  private disposed = false
  private builtGalleries = new Set<string>()
  private galleriesChanged = true
  private updated = false
  private nearbySlots = new Set<SlotRuntime>()
  private nearbyPedestals: number[] = []
  onTextureReady: ((texture: THREE.Texture) => void) | null = null
  private pedestals = new Map<number, Pedestal>()
  private mountedList: MountedDisplay[] = []
  private bareHelmStand: number | null = null
  /** Stands whose helmet another visitor is wearing. */
  private takenHelmStands = new Set<number>()
  private coin: HiddenCoin

  constructor(
    private scene: THREE.Scene,
    private assets: Assets,
  ) {
    this.coin = createHiddenCoin(assets)
  }

  ingestSlice(slice: StableHallSliceDto): void {
    this.epochId = slice.epochId
    this.nextIndex = slice.nextIndex
    this.totalSlots = slice.totalSlots
    this.coin.choose(slice.totalSlots)

    for (const slot of slice.slots) {
      if (this.slots.has(slot.index) || this.withdrawn.has(slot.index)) continue
      if (slot.display) this.slots.set(slot.index, { index: slot.index, piece: slot.display, status: 'idle' })
      else this.withdrawn.set(slot.index, slot.canvas ? slot.canvas.w * CONFIG.piece.scale : 0)
    }

    this.rebuildLayout()
  }

  private rebuildLayout(): void {
    const widths: number[] = []
    for (let i = 0; this.slots.has(i) || this.withdrawn.has(i); i++) {
      const slot = this.slots.get(i)
      widths.push(slot ? wallSize(slot.piece).width : this.withdrawn.get(i)!)
    }
    const isComplete = this.nextIndex === null && widths.length === this.totalSlots
    this.layout = computeLayout(widths, isComplete, hallDoorSpans())
    this.galleriesChanged = true

    for (const mount of this.mounted.values()) {
      const x = this.layout.centerX[mount.index]
      if (x !== undefined) mount.group.position.x = x
      const lift = this.layout.lift[mount.index] ?? 0
      mount.plaqueY += lift - mount.group.position.y
      mount.titleY += lift - mount.group.position.y
      mount.group.position.y = lift
    }
    for (const [i, pedestal] of this.pedestals) {
      const x = this.layout.pedestalX[i]
      if (x !== undefined) pedestal.group.position.x = x
    }
  }

  needsMore(visitorX: number): boolean {
    if (this.nextIndex === null) return false
    const laid = this.layout.known
    if (laid === 0) return true
    const lastCenter = this.layout.centerX[laid - 1] ?? 0
    return visitorX > lastCenter - CONFIG.loading.prefetchAheadUnits
  }

  setGalleryBuilt(key: string, built: boolean): void {
    if (built) this.builtGalleries.add(key)
    else this.builtGalleries.delete(key)
    this.galleriesChanged = true
  }

  /** Reconcile once when a gallery is built, removed, or resized by a new slice. */
  private syncGalleries(): void {
    if (!this.galleriesChanged) return
    this.galleriesChanged = false
    const spans = this.layout.rooms.filter((room) => this.builtGalleries.has(room.key))
    const near = (x: number) => spans.some((room) => x >= room.startX && x < room.endX)
    const next = new Set<SlotRuntime>()
    for (const slot of this.slots.values()) {
      if (near(this.layout.centerX[slot.index])) next.add(slot)
    }
    for (const slot of this.nearbySlots) {
      if (next.has(slot)) continue
      // A pending image may be used if the visitor walks back before it arrives.
      if (slot.status === 'loading') this.unmountMesh(slot.index)
      else this.unmount(slot.index)
    }
    this.nearbySlots = next
    this.nearbyPedestals = []
    this.layout.pedestalX.forEach((x, index) => {
      if (near(x)) this.nearbyPedestals.push(index)
      else if (this.pedestals.has(index)) this.removePedestal(index)
    })
  }

  update(now: number, dt: number, cameraX: number): void {
    this.syncGalleries()
    this.updated = true
    const wanted: { slot: SlotRuntime; distance: number }[] = []
    let mountedThisFrame = false

    for (const slot of this.nearbySlots) {
      const distance = Math.abs(this.layout.centerX[slot.index] - cameraX)
      const mounted = this.mounted.get(slot.index)
      if (slot.status !== 'ready' && !mounted && slot.piece.image.thumbhash) {
        if (!mountedThisFrame) {
          this.mount(slot)
          mountedThisFrame = true
        }
      } else if (mounted?.showsPlaceholder && !mounted.fade && slot.status === 'ready' && slot.texture) {
        this.beginFade(mounted, slot.texture, now)
      }

      if (slot.status === 'idle') {
        wanted.push({ slot, distance })
        continue
      }

      if (slot.status === 'error') {
        const attempts = slot.attempts ?? 0
        if (attempts < MAX_TEXTURE_ATTEMPTS && now >= (slot.retryAt ?? 0)) {
          wanted.push({ slot, distance })
        }
        continue
      }

      if (slot.inRangeAt === undefined) slot.inRangeAt = now

      if (slot.status === 'ready' && !this.mounted.has(slot.index)) {
        const arrivedAt = slot.inRangeAt ?? now
        const earliest = arrivedAt + CONFIG.statue.minDwellMs
        if (!mountedThisFrame && now >= Math.max(slot.readyAt ?? now, earliest)) {
          this.mount(slot)
          mountedThisFrame = true
        }
      }
    }

    wanted.sort((a, b) => a.distance - b.distance)
    for (const { slot } of wanted) {
      if (this.inFlight >= MAX_CONCURRENT_LOADS) break
      this.beginLoad(slot, now)
    }

    this.updateFades(now)
    this.updatePedestals(dt)
    for (const mount of this.mountedList) {
      const level = Math.abs(cameraX - mount.centerX) < mount.width / 2 + CONFIG.spotlight.nearMargin ? 1 : 0
      mount.light.update(dt, level)
    }
    this.coin.update(dt)
  }

  private beginFade(mount: MountedDisplay, texture: THREE.Texture, now: number): void {
    const mesh = new THREE.Mesh(
      mount.mesh.geometry,
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0 }),
    )
    mesh.position.copy(mount.mesh.position)
    mesh.position.z += 0.001
    mesh.userData.slotIndex = mount.index
    mount.group.add(mesh)
    mount.fade = { mesh, startedAt: now }
  }

  private updateFades(now: number): void {
    for (const mount of this.mountedList) {
      if (!mount.fade) continue
      const t = Math.min(1, (now - mount.fade.startedAt) / CROSSFADE_MS)
      const material = mount.fade.mesh.material as THREE.MeshBasicMaterial
      material.opacity = 1 - (1 - t) ** 2
      if (t < 1) continue

      const base = mount.mesh.material as THREE.MeshBasicMaterial
      base.map?.dispose()
      base.map = material.map
      base.needsUpdate = true
      mount.group.remove(mount.fade.mesh)
      material.dispose()
      mount.fade = undefined
      mount.showsPlaceholder = false
      markFirstPainting()
    }
  }

  private beginLoad(slot: SlotRuntime, now: number): void {
    slot.status = 'loading'
    slot.startedAt = now
    this.inFlight += 1

    const { url, avifUrl } = slot.piece.image
    loadDisplayTexture(prefersAvif() && avifUrl ? avifUrl : url)
      .finally(() => {
        this.inFlight -= 1
      })
      .then((texture) => {
        if (this.disposed || !this.nearbySlots.has(slot)) {
          disposeDisplayTexture(texture)
          slot.status = 'idle'
          return
        }
        this.onTextureReady?.(texture)
        slot.texture = texture
        slot.status = 'ready'
        slot.readyAt = performance.now()
        slot.attempts = 0
      })
      .catch(() => {
        if (this.disposed || !this.nearbySlots.has(slot)) {
          slot.status = 'idle'
          return
        }
        const attempts = (slot.attempts ?? 0) + 1
        slot.status = 'error'
        slot.attempts = attempts
        slot.retryAt = performance.now() + retryDelayMs(attempts)
      })
  }

  private mount(slot: SlotRuntime): void {
    const centerX = this.layout.centerX[slot.index]
    const map = slot.texture ?? (slot.piece.image.thumbhash ? placeholderTexture(slot.piece.image.thumbhash) : null)
    if (centerX === undefined || !map) return
    if (slot.texture) markFirstPainting()

    const piece = slot.piece
    const group = new THREE.Group()
    const lift = this.layout.lift[slot.index] ?? 0
    group.position.set(centerX, lift, 0)

    const bottom = CONFIG.displayBottomY
    const { width, height } = wallSize(piece)
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 1 }),
    )
    mesh.position.set(0, bottom + height / 2, 0)
    mesh.userData.slotIndex = slot.index
    group.add(mesh)

    const light = createPaintingLight(width, bottom, height)
    group.add(light.group)

    const plaqueHeight = CONFIG.plaque.width / this.assets.aspect.plaque
    const plaqueY = Math.max(
      bottom - CONFIG.plaque.gap - plaqueHeight / 2,
      CONFIG.baseboard.height + CONFIG.plaque.clearance + plaqueHeight / 2,
    )
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(CONFIG.plaque.width, plaqueHeight),
      new THREE.MeshBasicMaterial({
        map: this.assets.textures.plaque,
        transparent: true,
        opacity: 1,
      }),
    )
    plaque.position.set(0, plaqueY, CONFIG.plaque.z)
    group.add(plaque)

    this.coin.attach({
      index: slot.index,
      group,
      width,
      height,
      bottom,
      pedestalDx: this.pedestalAfter(centerX, width),
    })

    this.scene.add(group)
    this.mountedList = []
    this.mounted.set(slot.index, {
      index: slot.index,
      display: piece,
      group,
      mesh,
      light,
      centerX,
      width,
      height,
      plaqueY: plaqueY + lift,
      titleY: lift + bottom + height + CONFIG.displayTitleGap,
      showsPlaceholder: !slot.texture,
    })
    this.mountedList = [...this.mounted.values()]
  }

  private updatePedestals(dt: number): void {
    for (const i of this.nearbyPedestals) {
      let pedestal = this.pedestals.get(i)
      if (!pedestal) {
        pedestal = createPedestal(
          this.assets,
          this.layout.pedestalX[i],
          i,
          this.isBare(i),
        )
        this.scene.add(pedestal.group)
        this.pedestals.set(i, pedestal)
      }

      pedestal.setPending(!this.mounted.has(i + 1))
      pedestal.update(dt)
    }
  }

  private unmountMesh(index: number): void {
    const mount = this.mounted.get(index)
    if (!mount) return

    this.scene.remove(mount.group)
    this.coin.detach(index)
    mount.group.remove(mount.light.group)
    mount.light.dispose()
    mount.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      obj.geometry.dispose()
      if (obj.userData.sharedGroundShadow) return
      const material = obj.material as THREE.MeshBasicMaterial
      if (material.map?.userData.ownedByDisplay) material.map.dispose()
      material.dispose()
    })

    this.mounted.delete(index)
    this.mountedList = [...this.mounted.values()]
    const slot = this.slots.get(index)
    if (slot) slot.inRangeAt = undefined
  }

  private unmount(index: number): void {
    this.unmountMesh(index)

    const slot = this.slots.get(index)
    if (!slot) return

    if (slot.texture) {
      disposeDisplayTexture(slot.texture)
      slot.texture = undefined
    }
    slot.status = 'idle'
    slot.readyAt = undefined
    slot.attempts = 0
    slot.retryAt = undefined
  }

  private removePedestal(index: number): void {
    const pedestal = this.pedestals.get(index)
    if (!pedestal) return
    this.scene.remove(pedestal.group)
    pedestal.dispose()
    this.pedestals.delete(index)
  }

  hitTest(raycaster: THREE.Raycaster): PieceHit | null {
    const meshes = [...this.mounted.values()].map((m) => m.mesh)
    const hits = raycaster.intersectObjects(meshes, false)
    if (hits.length === 0) return null

    const hit = hits[0]
    if (!hit.uv) return null
    const mounted = this.mounted.get(hit.object.userData.slotIndex as number)
    if (!mounted) return null

    return { mounted, pieceId: mounted.display.pieceId }
  }

  hitTestPedestal(raycaster: THREE.Raycaster): Pedestal | null {
    const sprites = [...this.pedestals.values()].map((p) => p.sprite)
    const hit = pickPainted(raycaster, sprites)
    if (!hit) return null
    return [...this.pedestals.values()].find((p) => p.sprite === hit.object) ?? null
  }

  private isBare(index: number): boolean {
    return this.bareHelmStand === index || this.takenHelmStands.has(index)
  }

  setBareHelmStand(index: number | null): void {
    const previous = this.bareHelmStand
    this.bareHelmStand = index
    if (previous !== null) this.pedestals.get(previous)?.setBare(this.isBare(previous))
    if (index !== null) this.pedestals.get(index)?.setBare(true)
  }

  setTakenHelmStands(indices: ReadonlySet<number>): void {
    if (indices.size === this.takenHelmStands.size && [...indices].every((i) => this.takenHelmStands.has(i))) return
    const changed = new Set([...this.takenHelmStands, ...indices])
    this.takenHelmStands = new Set(indices)
    for (const index of changed) this.pedestals.get(index)?.setBare(this.isBare(index))
  }

  helmStandPoint(index: number, out: THREE.Vector3): THREE.Vector3 | null {
    const x = this.layout.pedestalX[index]
    if (x === undefined) return null
    const { stand } = CONFIG.helm
    const height = CONFIG.pedestal.height
    const width = height * (stand.drawing[0] / stand.drawing[1])
    return out.set(
      x + (stand.x / stand.drawing[0] - 0.5) * width,
      CONFIG.pedestal.centerY + (0.5 - stand.y / stand.drawing[1]) * height,
      CONFIG.pedestal.z,
    )
  }

  private pedestalAfter(centerX: number, width: number): number | null {
    const gapCentre = centerX + width / 2 + CONFIG.piece.gap / 2
    const x = this.layout.pedestalX.find((px) => Math.abs(px - gapCentre) < 1e-3)
    return x === undefined ? null : x - centerX
  }

  hitTestCoin(raycaster: THREE.Raycaster): boolean {
    const wall = this.coin.index === null ? undefined : this.mounted.get(this.coin.index)
    if (!wall) return false
    return this.coin.tap(raycaster, [wall.mesh, ...[...this.pedestals.values()].map((p) => p.sprite)])
  }

  releaseCoin(): void {
    this.coin.release()
  }

  getMounted(): readonly MountedDisplay[] {
    return this.mountedList
  }

  nearbyVoices(): PedestalVoice[] {
    const voices: PedestalVoice[] = []
    for (const pedestal of this.pedestals.values()) if (pedestal.voice) voices.push(pedestal.voice)
    return voices
  }

  /**
   * The paintings in the view around `cameraX`: none that can arrive (failed ones included), one
   * shown, or some still coming. 'pending' until the first update has placed the nearby galleries.
   */
  viewArt(cameraX: number, viewWidth: number): ViewArt {
    if (!this.updated) return 'pending'
    let coming = false
    for (const slot of this.nearbySlots) {
      const half = wallSize(slot.piece).width / 2
      if (Math.abs(this.layout.centerX[slot.index] - cameraX) > viewWidth / 2 + half) continue
      if (slot.status === 'ready') return 'ready'
      if (slot.status !== 'error' || (slot.attempts ?? 0) < MAX_TEXTURE_ATTEMPTS) coming = true
    }
    return coming ? 'loading' : 'none'
  }

  /** Nearby paintings still to load. */
  get pendingLoads(): number {
    let pending = 0
    for (const slot of this.nearbySlots) if (slot.status === 'idle' || slot.status === 'loading') pending++
    return pending
  }

  isFading(): boolean {
    return this.mountedList.some((mount) => mount.fade !== undefined)
  }

  stats(): { mounted: number; loaded: number; total: number } {
    let loaded = 0
    for (const slot of this.slots.values()) if (slot.status === 'ready') loaded++
    return { mounted: this.mounted.size, loaded, total: this.totalSlots }
  }

  dispose(): void {
    this.disposed = true
    for (const slot of this.nearbySlots) this.unmount(slot.index)
    this.nearbySlots.clear()
    for (const index of [...this.pedestals.keys()]) this.removePedestal(index)
    disposeSpotlights()
    disposeGroundShadows()
  }
}
