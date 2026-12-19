import type { AppSettings } from '../../../../../shared/types'

type IntegrationPatch = Partial<
  Pick<AppSettings, 'midiControl' | 'lightingControl' | 'timecodeCues'>
>

/** Keep failed writes visible even when the status reader would otherwise clear the error. */
export async function updateIntegration(
  patch: IntegrationPatch,
  refresh: () => Promise<void>,
  setError: (message: string | null) => void
): Promise<void> {
  setError(null)
  try {
    const result = await window.api.settings.update(patch)
    if (!result.success) {
      setError(result.error?.message ?? 'Could not save this setting.')
      return
    }
    await refresh()
  } catch (err) {
    setError(err instanceof Error ? err.message : 'Could not save this setting.')
  }
}
