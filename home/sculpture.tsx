import { useEffect, useRef, type PointerEvent } from 'react'
import { keyOf, type Blocks } from './animals.ts'
import { Scene, type Motion } from './scene.ts'

export type Tool = 'remove' | 'add'

// The blocks of one version, on screen. With a tool, blocks can be pulled out or added.
export function Sculpture({
  blocks,
  motion,
  portrait = false,
  tool,
  color = '#ffffff',
  lit,
  label,
  onRemove,
  onAdd,
  onPoint,
}: {
  blocks: Blocks
  motion?: Motion
  // True, or how much larger than the other portraits to draw it.
  portrait?: boolean | number
  tool?: Tool
  color?: string
  lit?: Iterable<string>
  label: string
  onRemove?: (key: string) => void
  onAdd?: (key: string) => void
  onPoint?: (key: string | null) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Scene>(undefined)
  // The block under a held mouse button, so that dragging pulls out one after another.
  const pulling = useRef(false)

  useEffect(() => {
    const element = canvas.current!
    const drawn = new Scene(element, Number(portrait))
    scene.current = drawn
    const resize = new ResizeObserver(() => drawn.resize(element.clientWidth, element.clientHeight))
    resize.observe(element)
    // The colors of the ground and the shadows depend on the theme.
    const theme = new MutationObserver(() => drawn.redraw())
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    return () => {
      resize.disconnect()
      theme.disconnect()
      drawn.stop()
    }
  }, [portrait])
  useEffect(() => scene.current!.show(blocks, motion), [blocks, motion])
  useEffect(() => scene.current!.light(lit ?? []), [lit])

  function point(event: PointerEvent) {
    const { left, top } = canvas.current!.getBoundingClientRect()
    const x = event.clientX - left
    const y = event.clientY - top
    const drawn = scene.current!
    const hit = drawn.hit(x, y)
    const place = tool === 'add' ? drawn.place(x, y) : null
    return { hit, place }
  }
  function leave() {
    pulling.current = false
    scene.current!.preview(null)
    scene.current!.mark(null)
    onPoint?.(null)
  }
  return (
    <canvas
      ref={canvas}
      className={'sculpture' + (tool ? ' ' + tool : '')}
      role="img"
      aria-label={label}
      onPointerMove={(event) => {
        if (event.pointerType === 'touch') return
        const { hit, place } = point(event)
        onPoint?.(hit?.key ?? null)
        canvas.current!.classList.toggle('over', tool === 'add' ? !!place : !!hit)
        if (tool === 'add') scene.current!.preview(place, color)
        else scene.current!.mark(hit?.key ?? null)
        if (tool === 'remove' && pulling.current && hit) onRemove?.(hit.key)
      }}
      onPointerDown={(event) => {
        const { hit } = point(event)
        if (tool === 'remove' && event.pointerType === 'mouse' && hit) {
          pulling.current = true
          onRemove?.(hit.key)
        }
      }}
      onPointerUp={() => (pulling.current = false)}
      onPointerLeave={leave}
      onClick={(event) => {
        const { hit, place } = point(event as unknown as PointerEvent)
        const { pointerType } = event.nativeEvent as globalThis.PointerEvent
        if (tool === 'add' && place) onAdd?.(keyOf(place))
        else if (tool === 'remove' && pointerType !== 'mouse' && hit) onRemove?.(hit.key)
        else if (!tool) onPoint?.(hit?.key ?? null)
      }}
    />
  )
}
