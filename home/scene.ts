// Draws blocks in the isometric style of the University diagrams and moves them between
// versions. It knows nothing about xitdb: it is handed one map of blocks after another.
import { ceiling, field, pointOf, type Blocks, type Point } from './animals.ts'

type Piece = Point & {
  color: string
  from: Point & { size: number }
  to: Point & { size: number }
  size: number
  start: number
  time: number
  arc: number
  key: string
}
export type Face = 'top' | 'left' | 'right'
export type Hit = { key: string; point: Point; face: Face }
// Without a motion, a big change bursts apart and a small one glides.
export type Motion = 'drop' | 'none'
type Way = Motion | 'glide' | 'burst'

// One block is this wide in scene units, and this tall.
const wide = 40
const tall = 21
const half = wide / 2
const quarter = wide / 4

const project = ({ x, y, z }: Point) => ({
  sx: (x - y) * half,
  sy: (x + y) * quarter - z * tall,
})

// Lighter and darker shades of a color, mixed in OKLCH so that hues stay clean.
const shade = (color: string, light: number) =>
  `oklch(from ${color} calc(l + ${light}) c h)`

function hexagon(path: Path2D, inset: number) {
  const w = half - inset
  const q = quarter - inset / 2
  path.moveTo(0, -q)
  path.lineTo(w, 0)
  path.lineTo(w, tall)
  path.lineTo(0, tall + q)
  path.lineTo(-w, tall)
  path.lineTo(-w, 0)
  path.closePath()
}

const sprites = new Map<string, HTMLCanvasElement>()
const pad = 4
function sprite(color: string, scale: number) {
  const id = color + '@' + scale
  const known = sprites.get(id)
  if (known) return known
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil((wide + 2 * pad) * scale)
  canvas.height = Math.ceil((tall + 2 * quarter + 2 * pad) * scale)
  const c = canvas.getContext('2d')!
  c.scale(scale, scale)
  c.translate(half + pad, quarter + pad)
  c.lineJoin = 'round'
  const fill = (points: [number, number][], from: string, to: string, box: number[]) => {
    const gradient = c.createLinearGradient(box[0], box[1], box[2], box[3])
    gradient.addColorStop(0, from)
    gradient.addColorStop(1, to)
    c.fillStyle = gradient
    c.beginPath()
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.closePath()
    c.fill()
  }
  // The outline comes first, so that the faces sit inside a soft dark edge.
  const outline = new Path2D()
  hexagon(outline, 0.6)
  c.fillStyle = c.strokeStyle = shade(color, -0.2)
  c.lineWidth = 2
  c.stroke(outline)
  c.fill(outline)
  const w = half - 0.7
  const q = quarter - 0.35
  fill(
    [
      [-w, 0.6],
      [-0.2, q + 0.5],
      [-0.2, tall + q - 0.2],
      [-w, tall - 0.2],
    ],
    shade(color, -0.03),
    shade(color, -0.09),
    [-w, 0, 0, tall],
  )
  fill(
    [
      [w, 0.6],
      [0.2, q + 0.5],
      [0.2, tall + q - 0.2],
      [w, tall - 0.2],
    ],
    shade(color, -0.1),
    shade(color, -0.17),
    [0, 0, w, tall],
  )
  fill(
    [
      [0, -q],
      [w, 0],
      [0, q],
      [-w, 0],
    ],
    shade(color, 0.11),
    shade(color, 0.03),
    [-w / 2, -q, w / 2, q],
  )
  // Light catches the front corner and the edges of the top.
  c.strokeStyle = '#fff'
  c.globalAlpha = 0.4
  c.lineWidth = 1
  c.beginPath()
  c.moveTo(-w + 1.5, 0.4)
  c.lineTo(0, q - 0.2)
  c.lineTo(w - 1.5, 0.4)
  c.moveTo(0, q)
  c.lineTo(0, tall + q - 2)
  c.stroke()
  sprites.set(id, canvas)
  return canvas
}

const ease = (t: number) => 1 - (1 - t) ** 3
const mix = (a: number, b: number, t: number) => a + (b - a) * t

export class Scene {
  private canvas: HTMLCanvasElement
  private pieces: Piece[] = []
  private frame = 0
  private width = 0
  private height = 0
  private ratio = 1
  private zoom = 1
  private origin = { x: 0, y: 0 }
  private lit = new Set<string>()
  private ghost: { point: Point; color: string } | null = null
  private marked: string | null = null
  private portrait: number
  private still = matchMedia('(prefers-reduced-motion: reduce)')

  // A portrait is framed around its animal and drawn at this scale. Otherwise, at 0, the
  // whole field is in view.
  constructor(canvas: HTMLCanvasElement, portrait = 0) {
    this.canvas = canvas
    this.portrait = portrait
  }

  resize(width: number, height: number) {
    this.ratio = Math.min(3, devicePixelRatio || 1)
    this.width = width
    this.height = height
    this.canvas.width = Math.round(width * this.ratio)
    this.canvas.height = Math.round(height * this.ratio)
    this.frameUp()
    this.draw()
  }

  private frameUp() {
    const { width, height } = this
    if (this.portrait && this.pieces.length) {
      const spots = this.pieces.map((piece) => project(piece.to))
      const xs = spots.map(({ sx }) => sx)
      const ys = spots.map(({ sy }) => sy)
      const left = Math.min(...xs) - half
      const right = Math.max(...xs) + half
      const bottom = Math.max(...ys) + tall + quarter + 22
      // Portraits share one scale, so a small animal looks small next to a big one.
      this.zoom = Math.min(width / 380, height / 330) * this.portrait
      this.origin = {
        x: width / 2 - ((left + right) / 2) * this.zoom,
        y: height - bottom * this.zoom,
      }
      return
    }
    // The field has to fit, with room above its far corner for the tallest animal.
    const deep = field * quarter * 2
    this.zoom = Math.min(width / (field * wide), height / (deep + 160))
    this.origin = { x: width / 2, y: height - (deep + 12) * this.zoom }
  }

  // Moves to another version. A block that stays put keeps its place. The others are
  // paired by color with the gaps they could fill, so a pile visibly turns back into a gecko.
  show(blocks: Blocks, wanted?: Motion) {
    const now = performance.now()
    let motion: Way = wanted ?? 'glide'
    if (this.still.matches) motion = 'none'
    const next: Piece[] = []
    const left = new Map(blocks)
    const loose: Piece[] = []
    for (const piece of this.pieces) {
      if (piece.to.size && left.get(piece.key) === piece.color) {
        left.delete(piece.key)
        next.push(piece)
      } else loose.push(piece)
    }
    const byColor = new Map<string, Piece[]>()
    for (const piece of loose)
      byColor.set(piece.color, [...(byColor.get(piece.color) ?? []), piece])
    const move = (piece: Piece, to: Point & { size: number }, i: number, total: number) => {
      const far = Math.hypot(piece.x - to.x, piece.y - to.y, piece.z - to.z)
      piece.from = { x: piece.x, y: piece.y, z: piece.z, size: piece.size }
      piece.to = to
      const order = total ? i / total : 0
      piece.start = now + (motion === 'drop' ? order * 420 : motion === 'burst' ? order * 90 : order * 160)
      piece.time = motion === 'burst' ? 620 + far * 34 : motion === 'drop' ? 420 : 380
      piece.arc = motion === 'burst' ? 3 + far * 0.55 : far > 1.5 ? 0.6 + far * 0.18 : 0
    }
    if (motion === 'glide' && left.size > 50) motion = 'burst'
    const targets = [...left].sort((a, b) => pointOf(a[0]).z - pointOf(b[0]).z)
    targets.forEach(([key, color], i) => {
      const to = { ...pointOf(key), size: 1 }
      let piece = byColor.get(color)?.shift()
      if (!piece) {
        const above = { x: to.x, y: to.y, z: to.z + (motion === 'drop' ? 7 : 2.5) }
        piece = { ...above, color, key, size: 0, from: { ...above, size: 0 }, to, start: 0, time: 1, arc: 0 }
      }
      piece.key = key
      move(piece, to, i, targets.length)
      next.push(piece)
    })
    // Whatever is left over has no place in this version.
    for (const group of byColor.values())
      for (const piece of group) {
        move(piece, { x: piece.x, y: piece.y, z: piece.z + 1.5, size: 0 }, 0, 0)
        piece.time = 240
        next.push(piece)
      }
    this.pieces = next
    if (this.portrait) this.frameUp()
    if (motion === 'none') for (const piece of next) piece.start = -Infinity
    this.wake()
  }

  redraw() {
    this.draw()
  }
  mark(key: string | null) {
    if (key === this.marked) return
    this.marked = key
    this.wake()
  }
  light(keys: Iterable<string>) {
    this.lit = new Set(keys)
    this.wake()
  }
  preview(point: Point | null, color = '#fff') {
    this.ghost = point && { point, color }
    this.wake()
  }

  private wake() {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick)
  }
  private tick = (now: number) => {
    this.frame = 0
    let moving = false
    for (const piece of this.pieces) {
      const t = Math.min(1, Math.max(0, (now - piece.start) / piece.time))
      const e = ease(t)
      piece.x = mix(piece.from.x, piece.to.x, e)
      piece.y = mix(piece.from.y, piece.to.y, e)
      piece.z = mix(piece.from.z, piece.to.z, e) + piece.arc * 4 * e * (1 - e)
      piece.size = mix(piece.from.size, piece.to.size, Math.min(1, e * 1.4))
      if (t < 1) moving = true
      else piece.arc = 0
    }
    if (!moving) this.pieces = this.pieces.filter((piece) => piece.to.size)
    this.draw()
    if (moving) this.wake()
  }

  private draw() {
    if (!this.width || !this.height) return
    const c = this.canvas.getContext('2d')!
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, this.canvas.width, this.canvas.height)
    const scale = this.zoom * this.ratio
    c.setTransform(scale, 0, 0, scale, this.origin.x * this.ratio, this.origin.y * this.ratio)
    const style = getComputedStyle(this.canvas)
    // The ground is a grid of dots, one per corner.
    if (!this.portrait) {
      c.fillStyle = style.getPropertyValue('--ground')
      for (let x = 0; x <= field; x++)
        for (let y = 0; y <= field; y++) {
          const { sx, sy } = project({ x, y, z: 0 })
          c.beginPath()
          c.ellipse(sx, sy + tall - quarter, 1.7, 1.1, 0, 0, 7)
          c.fill()
        }
    }
    this.shadow(c, style.getPropertyValue('--shade'))
    const order = [...this.pieces].sort(
      (a, b) => a.x + a.y - b.x - b.y || a.z - b.z || a.x - b.x,
    )
    const dim = this.lit.size > 0
    const block = (point: Point, color: string, size: number, alpha: number) => {
      const image = sprite(color, Math.ceil(scale * 2) / 2)
      const { sx, sy } = project(point)
      const w = (wide + 2 * pad) * size
      const h = (tall + 2 * quarter + 2 * pad) * size
      c.globalAlpha = alpha
      c.drawImage(image, sx - w / 2, sy + tall / 2 - h / 2, w, h)
    }
    for (const piece of order) {
      if (piece.size < 0.02) continue
      block(piece, piece.color, piece.size, dim && !this.lit.has(piece.key) ? 0.16 : 1)
      if (piece.key === this.marked) {
        const { sx, sy } = project(piece)
        c.globalAlpha = 0.45
        c.fillStyle = '#fff'
        c.translate(sx, sy)
        const shape = new Path2D()
        hexagon(shape, 0)
        c.fill(shape)
        c.translate(-sx, -sy)
      }
    }
    if (this.ghost) block(this.ghost.point, this.ghost.color, 1, 0.55)
    c.globalAlpha = 1
  }

  // Each cell is as dark as the lowest block above it makes it. Drawing the shadow small
  // and scaling it up blurs it.
  private shadow(c: CanvasRenderingContext2D, color: string) {
    const dark = new Map<string, number>()
    for (const { x, y, z, size } of this.pieces) {
      const cell = Math.round(x) + ',' + Math.round(y)
      dark.set(cell, Math.max(dark.get(cell) ?? 0, size / (1 + z * 0.55)))
    }
    const small = 0.16
    const w = (field + 6) * wide
    const h = (field + 6) * quarter * 2
    const soft = (Scene.soft ??= document.createElement('canvas'))
    soft.width = w * small
    soft.height = h * small
    const s = soft.getContext('2d')!
    s.scale(small, small)
    s.translate(w / 2, 3 * quarter * 2)
    s.fillStyle = color
    for (const [cell, strength] of dark) {
      const [x, y] = cell.split(',').map(Number)
      const { sx, sy } = project({ x, y, z: 0 })
      s.globalAlpha = strength
      s.beginPath()
      s.moveTo(sx, sy - quarter)
      s.lineTo(sx + half, sy)
      s.lineTo(sx, sy + quarter)
      s.lineTo(sx - half, sy)
      s.fill()
    }
    c.globalAlpha = 0.3
    c.imageSmoothingQuality = 'high'
    c.drawImage(soft, -w / 2 - 5, tall + 2 - 3 * quarter * 2, w, h)
    c.globalAlpha = 1
  }
  private static soft?: HTMLCanvasElement

  // The front block under a point of the canvas, in CSS pixels, and the face that was hit.
  hit(px: number, py: number): Hit | null {
    const x = (px - this.origin.x) / this.zoom
    const y = (py - this.origin.y) / this.zoom
    let best: { depth: number; hit: Hit } | null = null
    for (const piece of this.pieces) {
      if (!piece.to.size) continue
      const point = pointOf(piece.key)
      const { sx, sy } = project(point)
      const dx = (x - sx) / half
      const dy = (y - sy) / quarter
      const drop = tall / quarter
      if (Math.abs(dx) > 1 || dy < -1 + Math.abs(dx) || dy > drop + 1 - Math.abs(dx)) continue
      const face = dy <= 1 - Math.abs(dx) ? 'top' : dx < 0 ? 'left' : 'right'
      const depth = point.x + point.y + point.z
      if (!best || depth > best.depth) best = { depth, hit: { key: piece.key, point, face } }
    }
    return best?.hit ?? null
  }

  // Where a new block would go, on a block's face or on empty ground.
  place(px: number, py: number): Point | null {
    const hit = this.hit(px, py)
    const inside = (p: Point) =>
      p.x >= 0 && p.y >= 0 && p.x < field && p.y < field && p.z < ceiling ? p : null
    if (hit) {
      const { x, y, z } = hit.point
      return inside(
        hit.face === 'top'
          ? { x, y, z: z + 1 }
          : hit.face === 'left'
            ? { x, y: y + 1, z }
            : { x: x + 1, y, z },
      )
    }
    const u = (px - this.origin.x) / this.zoom / half
    const v = ((py - this.origin.y) / this.zoom - tall) / quarter
    return inside({ x: Math.round((u + v) / 2), y: Math.round((v - u) / 2), z: 0 })
  }

  stop() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
  }
}
