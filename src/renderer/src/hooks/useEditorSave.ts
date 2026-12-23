import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

// Includes saves started from editor buttons, shortcuts and document adapters.
let writes = 0
export function editorSavePending(): boolean {
  return writes > 0
}

export function useEditorSave(
  dirty: boolean,
  onDirtyChange?: (dirty: boolean) => void
): {
  isSaving: boolean
  saveOnce: (write: () => Promise<boolean>) => Promise<boolean>
} {
  const writing = useRef(false)
  const [isSaving, setSaving] = useState(false)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const latestDirty = useRef(dirty)
  useLayoutEffect(() => {
    latestDirty.current = dirty
  }, [dirty])
  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])
  const saveOnce = useCallback(
    async (write: () => Promise<boolean>): Promise<boolean> => {
      if (writing.current) return false
      writing.current = true
      writes++
      setSaving(true)
      try {
        const ok = await write()
        // A new song adopts a saved identity and mounts a new, clean editor.
        if (mounted.current && ok) onDirtyChange?.(latestDirty.current)
        return ok && (!mounted.current || !latestDirty.current)
      } finally {
        writes--
        writing.current = false
        setSaving(false)
      }
    },
    [onDirtyChange]
  )
  return { isSaving, saveOnce }
}
