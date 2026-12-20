import type { AppSettings, ProjectSlide, OutputProfile } from './types'
export function splitSectionForTarget(text: string, limit?: number): string[] {
  if (!limit || limit < 2) return [text]
  const pages = text
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .flatMap((stanza) => {
      const lines = stanza.split(/\r?\n/)
      const count = Math.ceil(lines.length / limit)
      const result: string[] = []
      for (let i = count; i > 0; i--)
        result.push(lines.splice(0, Math.ceil(lines.length / i)).join('\n'))
      return result
    })
  return pages
}
export function lyricSteps(slide: ProjectSlide, outputs: AppSettings['outputs']): number {
  return Math.max(
    1,
    ...Object.values(outputs ?? {})
      .filter((p) => p.enabled)
      .map((p) => splitSectionForTarget(slide.text, p.maxLinesPerSlide).length)
  )
}
export function lyricPage(
  slide: ProjectSlide,
  profile: OutputProfile,
  step: number,
  steps: number
): ProjectSlide {
  const pages = splitSectionForTarget(slide.text, profile.maxLinesPerSlide)
  if (pages.length === 1) return slide
  const index = Math.min(pages.length - 1, Math.floor((step * pages.length) / Math.max(1, steps)))
  const text = pages[index]
  return {
    ...slide,
    id: slide.id + '-page-' + index,
    text,
    richText: undefined,
    roleContent: { ...slide.roleContent, body: text }
  }
}
