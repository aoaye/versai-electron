import type { AppSettings, DisplayInfo, ProjectItem, ProjectSlide } from './types'
export interface Venue {
  name: string
  outputs: NonNullable<AppSettings['outputs']>
  stageRoutes: NonNullable<AppSettings['stageRoutes']>
  screens: DisplayInfo[]
  aspect: AppSettings['outputAspectRatio']
}
export function routingProblem(venue: Venue, screens: DisplayInfo[], profiles: string[]): string {
  const routes = venue.stageRoutes.routes.filter((r) => r.enabled)
  const used = new Set<number>()
  for (const route of routes)
    if (!profiles.includes(route.profileId)) return 'Missing Stage profile for ' + route.name
  for (const target of [venue.outputs.audience, venue.outputs.stream, ...routes]) {
    if (!target.enabled) continue
    if (target.displayId === undefined) {
      if (target === venue.outputs.stream) continue
      return 'Assign a screen to ' + ('name' in target ? target.name : target.id)
    }
    const saved = venue.screens.find((s) => s.id === target.displayId)
    const now = screens.find((s) => s.id === target.displayId)
    if (
      !saved ||
      !now ||
      saved.label !== now.label ||
      saved.isPrimary !== now.isPrimary ||
      saved.bounds.width !== now.bounds.width ||
      saved.bounds.height !== now.bounds.height
    )
      return 'Check missing or changed display ' + (saved?.label ?? target.displayId)
    if (used.has(now.id)) return 'Multiple outputs use ' + now.label
    used.add(now.id)
  }
  return ''
}
// A transcription check for a spoken handoff. Never authorises control.
export function cueCode(
  items: ProjectItem[],
  slides: Record<string, ProjectSlide[]>,
  item: number,
  slide: number
): string {
  if (!items[item] || !slides[items[item].id]?.[slide]) return ''
  const data = JSON.stringify(
    items.map((i) => [i.type, i.title, (slides[i.id] ?? []).map((s) => s.text)])
  )
  let sum = 0
  for (let i = 0; i < data.length; i++) sum = (Math.imul(sum, 31) + data.charCodeAt(i)) >>> 0
  return [item + 1, slide + 1, sum.toString(36).toUpperCase()].join('-')
}
