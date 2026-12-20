export interface Clip {
  start: number
  end: number
  level: number
  fade: number
  rewind: boolean
}
export function validClip(c: Clip, duration: number): boolean {
  return (
    [c.start, c.end, c.level, c.fade, duration].every(Number.isFinite) &&
    c.start >= 0 &&
    c.end <= duration &&
    c.end - c.start >= 0.25 &&
    c.level >= 0 &&
    c.level <= 100 &&
    c.fade >= 0 &&
    c.fade <= c.end - c.start
  )
}
export function clipTime(time: number, c?: Clip): number {
  return c ? Math.max(c.start, Math.min(c.end, time)) : Math.max(0, time)
}
export function followClip(
  el: HTMLMediaElement,
  c: Clip,
  loop: boolean,
  stopped?: () => void
): () => void {
  let complete = false
  function tick(): void {
    if (!Number.isFinite(el.duration) || el.seeking) return
    if (complete && el.paused) return
    complete = false
    const end = Math.min(el.duration, c.end)
    const t = el.currentTime
    el.volume = (c.level / 100) * (c.fade ? Math.min(1, Math.max(0, (end - t) / c.fade)) : 1)
    if (c.start >= end) {
      complete = true
      el.pause()
      stopped?.()
      return
    }
    if (t < c.start - 0.001) {
      el.currentTime = c.start
      return
    }
    if (t < end || (el.paused && !el.ended)) return
    if (!loop) {
      complete = true
      el.pause()
      stopped?.()
    }
    if (loop || c.rewind) {
      el.currentTime = c.start
      el.volume = c.level / 100
      if (loop && el.paused) void el.play().catch(() => {})
    } else if (t > end) el.currentTime = end
  }
  el.loop = false
  tick()
  const id = setInterval(tick, 30)
  el.addEventListener('ended', tick)
  return () => {
    clearInterval(id)
    el.removeEventListener('ended', tick)
  }
}
