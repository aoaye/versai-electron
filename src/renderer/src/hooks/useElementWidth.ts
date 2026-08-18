import { type RefObject, useEffect, useState } from 'react'

/**
 * Live `clientWidth` of an element via ResizeObserver. 0 until the node is attached.
 * Pass `observeKey` when the node is conditionally mounted (the ref object itself is stable).
 */
export function useElementWidth(ref: RefObject<HTMLElement | null>, observeKey?: unknown): number {
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const update = (): void => {
      setWidth(el.clientWidth)
    }
    update()

    const observer = new ResizeObserver(() => update())
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref, observeKey])

  return width
}
