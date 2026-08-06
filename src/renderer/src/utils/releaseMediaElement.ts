/**
 * Release decoder buffers held by a video/audio element (VRS-068).
 * Pause, detach the source, then load() so the element stops retaining media memory.
 */
export function releaseMediaElement(el: HTMLMediaElement | null | undefined): void {
  if (!el) return
  try {
    el.pause()
  } catch {
    /* ignore */
  }
  try {
    el.removeAttribute('src')
    // Drop any <source> children so load() cannot re-attach.
    while (el.firstChild) {
      el.removeChild(el.firstChild)
    }
    el.load()
  } catch {
    /* ignore — element may already be detached */
  }
}
