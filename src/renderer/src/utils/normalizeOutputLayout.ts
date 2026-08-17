import type { OutputProfile } from '../../../shared/types'

/** Map legacy layout values to supported output layouts. */
export function normalizeOutputLayout(layout: string | undefined): OutputProfile['layout'] {
  return layout === 'lower-third' ? 'lower-third' : 'full'
}
