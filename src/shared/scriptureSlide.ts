import type { ProjectSlide } from './types'

export function isScriptureSlide(slide?: ProjectSlide | null): boolean {
  return slide?.contentKind === 'scripture'
}
