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

/**
 * CSS `font-family` stack matching compositor Tailwind / theme classes.
 * Presentation ids (`outfit`, `playfair`, …) resolve to the same families
 * used by `.font-outfit` / `.font-playfair` / Tailwind defaults. Unknown
 * non-id strings are treated as raw CSS families (region authoring).
 */
export function resolvePresentationFontFamilyCss(font?: string | null): string {
  switch (font) {
    case 'serif':
      return 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif'
    case 'mono':
      return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'
    case 'outfit':
      return "'Outfit', sans-serif"
    case 'playfair':
      return "'Playfair Display', serif"
    case 'sans':
    case undefined:
    case null:
    case '':
      return 'ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"'
    default:
      return font
  }
}

/** Web-font face names that must be confirmed loaded before caching metrics. */
export function presentationFontFacesToLoad(font?: string | null): string[] {
  switch (font) {
    case 'outfit':
      return ['Outfit']
    case 'playfair':
      return ['Playfair Display']
    default:
      return []
  }
}
