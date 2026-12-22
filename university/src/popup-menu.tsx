import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { Check, ChevronDown } from 'lucide-react'

type Item<T> = {
  value: T
  label: string
  icon?: ReactNode
  prefix?: string
  href?: string
}

type Props<T> = {
  id?: string
  label: string
  title?: string
  className?: string
  children?: ReactNode
  heading?: string
  items: Item<T>[]
  value?: T
  onSelect?: (value: T) => void
  align?: 'start' | 'end'
}

// The browser's top layer keeps the menu out of scroll containers and above expanded diagrams.
export function PopupMenu<const T extends string | number>({
  id,
  label,
  title,
  className = '',
  children,
  heading,
  items,
  value,
  onSelect,
  align = 'start',
}: Props<T>) {
  const menuId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const current = useMemo(() => items.findIndex((item) => item.value === value), [items, value])
  const fromEnd = useRef(false)
  const search = useRef({ text: '', time: 0 })

  useLayoutEffect(() => {
    if (!open) return
    const button = trigger.current!
    const menu = popup.current!
    function position() {
      const rect = button.getBoundingClientRect()
      const width = document.documentElement.clientWidth
      const height = window.innerHeight
      if (!rect.width || rect.bottom < 0 || rect.top > height) {
        menu.hidePopover()
        return
      }
      const below = height - rect.bottom - 14
      const above = rect.top - 14
      const up = below < Math.min(menu.scrollHeight + 2, 400) && above > below
      menu.style.maxHeight = Math.min(400, up ? above : below) + 'px'
      const left = align === 'end' ? rect.right - menu.offsetWidth : rect.left
      menu.style.left = Math.max(8, Math.min(left, width - menu.offsetWidth - 8)) + 'px'
      menu.style.top = (up ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6) + 'px'
    }
    position()
    const rows = menu.querySelectorAll<HTMLElement>('.menu-item')
    const index = current >= 0 ? current : fromEnd.current ? rows.length - 1 : 0
    rows[index]?.focus({ preventScroll: true })
    rows[index]?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    fromEnd.current = false
    search.current.text = ''
    const scroll = (e: Event) => {
      if (e.target !== menu) position()
    }
    window.addEventListener('resize', position)
    window.addEventListener('scroll', scroll, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [open, current, align])

  function close() {
    popup.current!.hidePopover()
    trigger.current!.focus({ preventScroll: true })
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const { key } = event
    if (key === 'Escape' || key === 'Tab') {
      if (key === 'Escape') event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('.menu-item'))
    const index = rows.indexOf(event.target as HTMLElement)
    let next: number
    if (key === 'ArrowDown') next = (index + 1) % rows.length
    else if (key === 'ArrowUp') next = (index + rows.length - 1) % rows.length
    else if (key === 'Home') next = 0
    else if (key === 'End') next = rows.length - 1
    else if (key === ' ') {
      event.preventDefault()
      rows[index]?.click()
      return
    } else if (key.length === 1) {
      const { time, text } = search.current
      const query = (event.timeStamp - time < 600 ? text : '') + key.toLowerCase()
      search.current = { time: event.timeStamp, text: query }
      next = items.findIndex(
        (item) =>
          item.label.toLowerCase().startsWith(query) ||
          item.prefix?.toLowerCase().startsWith(query),
      )
    } else return
    event.preventDefault()
    rows[next]?.focus()
  }

  const selected = items[current]
  const description = selected
    ? [selected.prefix, selected.label].filter(Boolean).join(' ')
    : typeof children === 'string'
      ? children
      : undefined
  return (
    <>
      <button
        type="button"
        id={id}
        className={'popup-trigger ' + className}
        aria-label={label}
        aria-description={description}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        popoverTarget={menuId}
        ref={trigger}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            fromEnd.current = event.key === 'ArrowUp'
            event.currentTarget.click()
          }
        }}
      >
        {selected?.icon}
        {children ?? selected?.label}
        <ChevronDown />
      </button>
      <div
        ref={popup}
        id={menuId}
        className="menu"
        popover="auto"
        role="menu"
        aria-label={label}
        onToggle={(event) => setOpen(event.newState === 'open')}
        onKeyDown={navigate}
      >
        {open && heading && <div className="menu-heading">{heading}</div>}
        {open &&
          items.map((item, index) => {
            const active = index === current
            const content = (
              <>
                {item.icon}
                {item.prefix && <small>{item.prefix}</small>}
                <span>{item.label}</span>
                {active && <Check className="menu-check" />}
              </>
            )
            const props = {
              className: 'menu-item',
              tabIndex: -1,
              onClick: () => {
                close()
                onSelect?.(item.value)
              },
            }
            return item.href ? (
              <a
                key={item.value}
                {...props}
                href={item.href}
                role="menuitem"
                aria-current={active ? 'page' : undefined}
              >
                {content}
              </a>
            ) : (
              <button
                key={item.value}
                {...props}
                type="button"
                role={value === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={value === undefined ? undefined : active}
              >
                {content}
              </button>
            )
          })}
      </div>
    </>
  )
}
