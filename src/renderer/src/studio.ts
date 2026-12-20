import { useEffect, useState } from 'react'
import {
  studioClipboard,
  serializeSession,
  type StudioSelection,
  type StudioSession
} from '../../shared/studio'
export function useStudio(): boolean {
  const [enabled, set] = useState(false)
  useEffect(() => {
    void window.api?.studio
      ?.available()
      .then(set)
      .catch(() => set(false))
  }, [])
  return enabled
}
export async function copyStudio(item: StudioSelection): Promise<void> {
  const fields = studioClipboard(item)
  try {
    await navigator.clipboard.write([
      new ClipboardItem(
        Object.fromEntries(
          Object.entries(fields).map(([type, value]) => [
            type,
            new Blob([value], { type: type.replace(/^web /, '') })
          ])
        )
      )
    ])
  } catch {
    await navigator.clipboard.writeText(fields['text/plain'])
  }
}
export function exportStudio(session: StudioSession): void {
  const a = document.createElement('a')
  const url = URL.createObjectURL(
    new Blob([serializeSession(session)], { type: 'application/json' })
  )
  a.href = url
  a.download = 'versai-session.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
