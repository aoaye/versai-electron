import { toLocalFileUrl } from '../../../shared/utils'
import versaiLogoWhite from '../assets/logos/versai-white.png'

export type PresentationFontId = 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'

export const PRESENTATION_FONT_OPTIONS: { id: PresentationFontId; label: string }[] = [
  { id: 'sans', label: 'Sans' },
  { id: 'serif', label: 'Serif' },
  { id: 'mono', label: 'Mono' },
  { id: 'outfit', label: 'Outfit' },
  { id: 'playfair', label: 'Playfair' }
]

/** Logo mode image: church upload when set, otherwise bundled VersAI wordmark. */
export function resolveOutputLogoSrc(churchLogoPath?: string | null): string {
  const trimmed = churchLogoPath?.trim()
  if (trimmed) return toLocalFileUrl(trimmed)
  return versaiLogoWhite
}

export function getPresentationFontClass(font?: string | null): string {
  switch (font) {
    case 'serif':
      return 'font-serif'
    case 'mono':
      return 'font-mono'
    case 'outfit':
      return 'font-outfit'
    case 'playfair':
      return 'font-playfair'
    case 'sans':
    default:
      return 'font-sans'
  }
}
