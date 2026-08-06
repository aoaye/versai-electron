import type { AppSettings, OutputProfile } from '../../../shared/types'

type OutputsMap = NonNullable<AppSettings['outputs']>

/**
 * Open windows for outputs marked enabled in settings.
 * Used after operator-ready (idle) or explicit Outputs actions — not on the
 * critical startup path (VRS-067).
 */
export async function openEnabledOutputWindows(
  outputs: OutputsMap | null | undefined,
  opts?: {
    /** Persist audience displayId when auto-assigning an external screen. */
    updateAudienceDisplayId?: (displayId: number) => Promise<void> | void
  }
): Promise<void> {
  if (!outputs) return

  if (outputs.audience?.enabled) {
    let audienceDisplayId = outputs.audience.displayId
    if (audienceDisplayId === undefined) {
      const res = await window.api.display?.getScreens()
      const displays = res?.success && res.data ? res.data : []
      const external = displays.find((d) => !d.isPrimary)
      if (external) {
        audienceDisplayId = external.id
        await opts?.updateAudienceDisplayId?.(external.id)
      }
    }
    await window.api.audience.openWindow(audienceDisplayId)
  }

  if (outputs.stage?.enabled && outputs.stage.displayId !== undefined) {
    await window.api.stage?.openWindow(outputs.stage.displayId)
  }

  if (outputs.stream?.enabled) {
    await window.api.stream?.openWindow(outputs.stream.displayId, {
      transparent: outputs.stream.backgroundMode === 'transparent'
    })
  }
}

export function mergeAudienceDisplayId(
  outputs: OutputsMap,
  displayId: number
): Record<'audience' | 'stage' | 'stream', OutputProfile> {
  return {
    ...outputs,
    audience: { ...outputs.audience, displayId }
  }
}
