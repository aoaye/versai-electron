import { useEffect, useRef } from 'react'
import { useSettingsStore } from '../stores'
import { useEntitlementStore, isCapabilityAllowedInStore } from '../stores/entitlementStore'
import { getAudioRoutingEngine } from '../audio/audioRoutingEngine'
import {
  AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
  isAudioRoutingActivationAllowed
} from '../../../shared/audioRouting'

/**
 * After settings hydrate, activate a previously-enabled routing profile once.
 */
export function useAudioRoutingHydrate(): void {
  const didRun = useRef(false)
  const audioRouting = useSettingsStore((s) => s.audioRouting)
  const updateSettings = useSettingsStore((s) => s.updateSettings)
  const entitlementsHydrated = useEntitlementStore((s) => s.hydrated)

  useEffect(() => {
    if (didRun.current) return
    if (!entitlementsHydrated) return
    const profile =
      audioRouting.profiles.find((p) => p.id === audioRouting.activeProfileId) ??
      audioRouting.profiles[0]
    // Wait until settings have been loaded (non-default library or enabled flag).
    if (!profile) return
    if (!profile.enabled) {
      didRun.current = true
      return
    }
    if (
      !profile.device ||
      !isAudioRoutingActivationAllowed(
        isCapabilityAllowedInStore(AUDIO_ROUTING_MULTICHANNEL_CAPABILITY)
      )
    ) {
      didRun.current = true
      return
    }
    didRun.current = true
    void (async () => {
      const st = await getAudioRoutingEngine().activate(profile)
      if (st.phase === 'failed' || st.phase === 'unavailable' || st.phase === 'inactive') {
        await updateSettings({
          audioRouting: {
            ...useSettingsStore.getState().audioRouting,
            profiles: useSettingsStore
              .getState()
              .audioRouting.profiles.map((p) =>
                p.id === profile.id ? { ...p, enabled: false, remapNeeded: true } : p
              )
          }
        })
      }
    })()
  }, [audioRouting, updateSettings, entitlementsHydrated])
}
