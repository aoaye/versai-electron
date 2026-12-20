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
  const mode = profile.lyricLanguage ?? 'original'
  const variants = slide.alternateLyrics
  const alternate =
    mode === 'original'
      ? undefined
      : mode === 'phonetic' || mode === 'transliteration'
        ? variants?.transliteration
        : variants?.translation
  if (pages.length === 1 && !alternate?.trim()) return slide
  const index = Math.min(pages.length - 1, Math.floor((step * pages.length) / Math.max(1, steps)))
  const primary = pages[index]
  const lines = alternate
    ?.trim()
    .split(/\r?\n/)
    .filter((s) => s.trim())
  const start = pages.slice(0, index).reduce((n, page) => n + page.split('\n').length, 0)
  const secondary =
    lines?.length === slide.text.split(/\r?\n/).filter((s) => s.trim()).length
      ? lines.slice(start, start + primary.split('\n').length).join('\n')
      : pages.length === 1
        ? alternate?.trim()
        : undefined
  const both = mode === 'bilingual' || mode === 'phonetic'
  const text = secondary ? (both ? primary + '\n' + secondary : secondary) : primary
  return {
    ...slide,
    ...(secondary
      ? {
          projectedLyrics: {
            primary: both ? primary : '',
            secondary,
            color: variants?.color ?? '#b4dcff',
            scale: variants?.scale ?? 0.85
          }
        }
      : {}),
    id: pages.length === 1 ? slide.id : slide.id + '-page-' + index,
    text,
    richText: undefined,
    roleContent: { ...slide.roleContent, body: text }
  }
}
