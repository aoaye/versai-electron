import { useEffect, useRef } from 'react'
import type { DisplayInfo } from '../../../shared/types'
import type { ToastType } from '../components/ui/Toast'
import {
  PRIMARY_STAGE_ROUTE_ID,
  getStageRoute,
  normaliseStageRouteLibrary,
  upsertStageRoute,
  type StageRouteLibrary
} from '../../../shared/stageRoutes'
import { useSettingsStore } from '../stores'
import { openStageRouteAndSync } from './syncOutputPayloads'
import { recordStageOperatorAction } from '../live/serviceEventInstrumentation'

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
      const newlyAdded = prev === null ? [] : displays.filter((d) => !prev.has(d.id))
      knownDisplayIdsRef.current = ids

      const { outputs, stageRoutes, stageProfiles, updateSettings } = useSettingsStore.getState()
      if (!outputs) return

      let nextOutputs = { ...outputs }
      let nextRoutes: StageRouteLibrary = normaliseStageRouteLibrary(
        stageRoutes,
        stageProfiles.activeProfileId
      )
      let changed = false
      let audienceReopen: number | undefined | 'primary-windowed' | null = null
      const routesToReopen: Array<{ routeId: string; displayId: number }> = []

      for (const route of nextRoutes.routes) {
        if (route.displayId === undefined) continue
        if (ids.has(route.displayId)) {
          if (route.bindingStatus === 'disconnected') {
            nextRoutes = upsertStageRoute(nextRoutes, {
              ...route,
              bindingStatus: 'available'
            })
            changed = true
            if (route.enabled) {
              routesToReopen.push({ routeId: route.id, displayId: route.displayId })
              toast(`${route.name} display reconnected`, 'success')
              recordStageOperatorAction('stage-route', `reconnect:${route.id}:${route.displayId}`)
            }
          }
          continue
        }

        if (route.bindingStatus !== 'disconnected') {
          nextRoutes = upsertStageRoute(nextRoutes, {
            ...route,
            bindingStatus: 'disconnected'
          })
          changed = true
          if (route.id === PRIMARY_STAGE_ROUTE_ID) {
            void window.api.stage?.closeWindow()
          } else {
            void window.api.stage?.closeRouteWindow(route.id)
          }
          toast(
            `${route.name} display disconnected — binding retained. Reassign in Settings when ready.`,
            'warning'
          )
          recordStageOperatorAction(
            'stage-route',
            `disconnect:${route.id}:${route.displayId ?? 'none'}`
          )
        }
      }

      if (nextOutputs.stream?.displayId !== undefined && !ids.has(nextOutputs.stream.displayId)) {
        nextOutputs = {
          ...nextOutputs,
          stream: { ...nextOutputs.stream, displayId: undefined, enabled: false }
        }
        changed = true
        void window.api.stream?.closeWindow()
      }

      const audience = nextOutputs.audience
      if (audience) {
        const lostAssignment = audience.displayId !== undefined && !ids.has(audience.displayId)
        const onPrimaryOrUnset =
          audience.displayId === undefined || audience.displayId === primary?.id
        const alreadyOnExternal =
          audience.displayId !== undefined && externals.some((e) => e.id === audience.displayId)

        const newlyAddedExternals = newlyAdded.filter((d) => !d.isPrimary)
        if (
          audience.enabled &&
          newlyAddedExternals.length > 0 &&
          !alreadyOnExternal &&
          (onPrimaryOrUnset || lostAssignment)
        ) {
          const target = newlyAddedExternals[0]
          nextOutputs = {
            ...nextOutputs,
            audience: { ...audience, displayId: target.id, enabled: true }
          }
          changed = true
          audienceReopen = target.id
          toast(`Audience moved to ${target.label}`, 'success')
        } else if (lostAssignment) {
          nextOutputs = {
            ...nextOutputs,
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
        const primaryRoute = getStageRoute(nextRoutes, PRIMARY_STAGE_ROUTE_ID)
        if (primaryRoute) {
          nextOutputs = {
            ...nextOutputs,
            stage: {
              ...nextOutputs.stage,
              enabled: primaryRoute.enabled,
              displayId: primaryRoute.displayId
            }
          }
        }
        void updateSettings({ outputs: nextOutputs, stageRoutes: nextRoutes }).then(() => {
          if (audienceReopen === 'primary-windowed') {
            void window.api.audience.openWindow(undefined)
          } else if (typeof audienceReopen === 'number') {
            void window.api.audience.openWindow(audienceReopen)
          }
          for (const reopen of routesToReopen) {
            void openStageRouteAndSync(reopen.routeId, reopen.displayId).then((opened) => {
              if (!opened) {
                toast(
                  `Could not reopen Stage route ${reopen.routeId} — check entitlements.`,
                  'warning'
                )
              }
            })
          }
        })
      }
    })
  }, [toast])
}
