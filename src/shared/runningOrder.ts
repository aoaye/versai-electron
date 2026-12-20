import type { ProjectItem } from './types'

export function clockTarget(time: string, now: number): number {
  const target = new Date(now)
  const [hour, minute] = time.split(':').map(Number)
  target.setHours(hour, minute, 0, 0)
  if (target.getTime() <= now) target.setDate(target.getDate() + 1)
  return target.getTime()
}

export function runningOrder(
  items: ProjectItem[],
  now: number
): Array<{ item: ProjectItem; target: number; end: number }> {
  let end = now
  let previous: number | undefined
  return items.map((item) => {
    const { start, minutes } = item.timing ?? {}
    let target = end
    if (start) {
      const date = new Date(previous ?? now)
      const [hour, minute] = start.split(':').map(Number)
      date.setHours(hour, minute, 0, 0)
      if (previous !== undefined && date.getTime() < previous - 12 * 3600_000)
        date.setDate(date.getDate() + 1)
      previous = date.getTime()
      target = Math.max(end, previous)
    }
    end = target + (minutes ?? 0) * 60000
    return { item, target, end }
  })
}

export type Run = {
  index: number
  elapsed: number
  since: number | null
  extra: number
  actual: number[]
}
export function elapsed(run: Run, now: number): number {
  return run.elapsed + (run.since === null ? 0 : Math.max(0, now - run.since))
}
export function advance(run: Run, count: number, repeat: boolean, now: number): Run {
  const actual = [...run.actual]
  actual[run.index] = (actual[run.index] ?? 0) + elapsed(run, now)
  const index = repeat ? (run.index + 1) % count : run.index + 1
  return {
    index,
    actual,
    elapsed: 0,
    extra: 0,
    since: index === count || run.since === null ? null : now
  }
}

export function printRows(items: ProjectItem[], privateCopy: boolean): string[][] {
  return items.map(({ title, timing, notes }) => [
    timing?.start ?? '',
    title,
    timing?.minutes ? timing.minutes + ' min' : '',
    ...(privateCopy ? [timing?.owner ?? '', notes ?? ''] : [])
  ])
}
