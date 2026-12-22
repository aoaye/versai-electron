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
export async function copyPlainText(text: string): Promise<void> {
  const writer = window.api?.app?.writeClipboardText
  if (writer) {
    const res = await writer(text)
    if (res?.success) return
  }
  await navigator.clipboard.writeText(text)
}

export async function copyStudio(item: StudioSelection): Promise<void> {
  const fields = studioClipboard(item)
  try {
    await copyPlainText(fields['text/plain'])
  } catch {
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
