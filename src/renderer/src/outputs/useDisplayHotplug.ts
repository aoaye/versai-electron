import { useEffect, useRef } from 'react'
import type { DisplayInfo } from '../../../shared/types'
import type { ToastType } from '../components/ui/Toast'
import { useSettingsStore } from '../stores'

export function useDisplayHotplug(opts: {
  isSettingsOpen: boolean
  onScreens: (screens: DisplayInfo[]) => void
  toast: (message: string, type?: ToastType) => void
}): void {
  const { isSettingsOpen, onScreens, toast } = opts
  const knownDisplayIdsRef = useRef<Set<number> | null>(null)
  const onScreensRef = useRef(onScreens)

  useEffect(() => {
    onScreensRef.current = onScreens
  })

  useEffect(() => {
    window.api.display?.getScreens().then((res) => {
      if (res.success && res.data) {
        onScreensRef.current(res.data)
        if (knownDisplayIdsRef.current === null) {
          knownDisplayIdsRef.current = new Set(res.data.map((d) => d.id))
        }
      }
    })
  }, [])

  useEffect(() => {
    if (isSettingsOpen) {
      window.api.display.getScreens().then((res) => {
        if (res.success && res.data) {
          onScreensRef.current(res.data)
        }
      })
    }
  }, [isSettingsOpen])

  useEffect(() => {
    if (!window.api.display?.onDisplaysChanged) return

    return window.api.display.onDisplaysChanged((displays) => {
      onScreensRef.current(displays)
      const ids = new Set(displays.map((d) => d.id))
      const primary = displays.find((d) => d.isPrimary)
      const externals = displays.filter((d) => !d.isPrimary)
      const prev = knownDisplayIdsRef.current
      const newlyAddedExternals = prev === null ? [] : externals.filter((d) => !prev.has(d.id))
      knownDisplayIdsRef.current = ids

      const current = useSettingsStore.getState().outputs
      if (!current) return

      let next = { ...current }
      let changed = false
      let audienceReopen: number | undefined | 'primary-windowed' | null = null

      ;(['stage', 'stream'] as const).forEach((role) => {
        const profile = next[role]
        if (profile?.displayId !== undefined && !ids.has(profile.displayId)) {
          next = {
            ...next,
            [role]: { ...profile, displayId: undefined, enabled: false }
          }
          changed = true
          if (role === 'stage') void window.api.stage?.closeWindow()
          if (role === 'stream') void window.api.stream?.closeWindow()
        }
      })

      const audience = next.audience
      if (audience) {
        const lostAssignment = audience.displayId !== undefined && !ids.has(audience.displayId)
        const onPrimaryOrUnset =
          audience.displayId === undefined || audience.displayId === primary?.id
        const alreadyOnExternal =
          audience.displayId !== undefined && externals.some((e) => e.id === audience.displayId)

        if (
          audience.enabled &&
          newlyAddedExternals.length > 0 &&
          !alreadyOnExternal &&
          (onPrimaryOrUnset || lostAssignment)
        ) {
          const target = newlyAddedExternals[0]
          next = {
            ...next,
            audience: { ...audience, displayId: target.id, enabled: true }
          }
          changed = true
          audienceReopen = target.id
          toast(`Audience moved to ${target.label}`, 'success')
        } else if (lostAssignment) {
          next = {
            ...next,
            audience: { ...audience, displayId: undefined }
          }
          changed = true
          if (audience.enabled) {
            audienceReopen = 'primary-windowed'
            toast(
              'External display disconnected — Audience is windowed on this screen. Reassign a display in Settings when ready.',
              'warning'
            )
          }
        }
      }

      if (changed) {
        void useSettingsStore
          .getState()
          .updateSettings({ outputs: next })
          .then(() => {
            if (audienceReopen === 'primary-windowed') {
              void window.api.audience.openWindow(undefined)
            } else if (typeof audienceReopen === 'number') {
              void window.api.audience.openWindow(audienceReopen)
            }
          })
      }
    })
  }, [toast])
}
