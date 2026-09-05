import { AUDIO_ROUTING_MULTICHANNEL_CAPABILITY } from '../audioRouting/types'
import { NDI_INTEGRATION_CAPABILITY } from '../ndi/types'
import { MIDI_INTEGRATION_CAPABILITY } from '../midiControl/types'
import { LIGHTING_INTEGRATION_CAPABILITY } from '../lightingControl/types'
import { TIMECODE_CUES_INTEGRATION_CAPABILITY } from '../timecodeCues/types'
import { STAGE_MULTI_PROFILE_CAPABILITY } from '../stageProfiles/types'
import { buildCoreFreeDefinitions } from './coreBaseline'
import {
  CAPABILITY_CATALOGUE_FORMAT_VERSION,
  type CapabilityCatalogue,
  type CapabilityDefinition,
  type ProductCapabilityMapping
} from './types'

function def(
  partial: Omit<CapabilityDefinition, 'clientVersionMin' | 'clientVersionMax'> & {
    clientVersionMin?: string | null
    clientVersionMax?: string | null
  }
): CapabilityDefinition {
  return {
    clientVersionMin: partial.clientVersionMin ?? null,
    clientVersionMax: partial.clientVersionMax ?? null,
    ...partial
  }
}

/** Production + representative future capabilities (fixtures — not feature implementations). */
export function buildProductionCapabilityDefinitions(): CapabilityDefinition[] {
  return [
    ...buildCoreFreeDefinitions(),
    def({
      key: STAGE_MULTI_PROFILE_CAPABILITY,
      valueKind: 'boolean',
      scopes: ['user', 'organization', 'service_run'],
      coreFree: false,
      unavailableBehaviour: 'deny',
      description: 'Simultaneous multi-profile Stage outputs'
    }),
    def({
      key: NDI_INTEGRATION_CAPABILITY,
      valueKind: 'boolean',
      scopes: ['user', 'device', 'organization', 'service_run'],
      coreFree: false,
      unavailableBehaviour: 'deny',
      description: 'NDI High Bandwidth SDR send'
    }),
    def({
      key: MIDI_INTEGRATION_CAPABILITY,
      valueKind: 'boolean',
      scopes: ['user', 'device', 'organization', 'service_run'],
      coreFree: false,
      unavailableBehaviour: 'deny',
      description: 'MIDI control mapping administration'
    }),
    def({
      key: LIGHTING_INTEGRATION_CAPABILITY,
      valueKind: 'boolean',
      scopes: ['user', 'device', 'organization', 'service_run'],
      coreFree: false,
      unavailableBehaviour: 'deny',
      description: 'Lighting control (Art-Net / sACN) administration'
    }),
    def({
      key: TIMECODE_CUES_INTEGRATION_CAPABILITY,
      valueKind: 'boolean',
      scopes: ['user', 'device', 'organization', 'service_run'],
      coreFree: false,
      unavailableBehaviour: 'deny',
      description: 'Time-coded cue sequence administration'
    }),
    def({
      key: AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
      valueKind: 'boolean',
      scopes: ['user', 'device', 'organization', 'service_run'],
      coreFree: false,
      unavailableBehaviour: 'deny',
      description: 'One-device multichannel audio routing'
    }),
    def({
      key: 'ai.local.transcription',
      valueKind: 'boolean',
      scopes: ['user', 'device'],
      coreFree: false,
      unavailableBehaviour: 'degrade',
      description: 'Local on-device transcription backends'
    }),
    def({
      key: 'cloud.collaboration.projects',
      valueKind: 'boolean',
      scopes: ['user', 'organization'],
      coreFree: false,
      unavailableBehaviour: 'hide',
      description: 'Cloud project collaboration (future)'
    }),
    def({
      key: 'organization.publishing',
      valueKind: 'boolean',
      scopes: ['organization'],
      coreFree: false,
      unavailableBehaviour: 'deny',
      description: 'Organization content publishing (future)'
    }),
    def({
      key: 'ai.remote.allowance',
      valueKind: 'consumable',
      scopes: ['user', 'organization'],
      coreFree: false,
      unavailableBehaviour: 'deny',
      description: 'Remote AI request allowance (future)'
    }),
    def({
      key: 'outputs.stage.route_limit',
      valueKind: 'quantity',
      scopes: ['user', 'organization', 'service_run'],
      coreFree: false,
      unavailableBehaviour: 'deny',
      description: 'Maximum simultaneous Stage routes'
    })
  ]
}

export function buildCapabilityCatalogue(
  overrides?: Partial<CapabilityCatalogue>
): CapabilityCatalogue {
  return {
    formatVersion: CAPABILITY_CATALOGUE_FORMAT_VERSION,
    label: overrides?.label ?? 'versai-capability-catalogue',
    capabilities: overrides?.capabilities ?? buildProductionCapabilityDefinitions()
  }
}

/** Example product mapping — opaque ids only; never branch UI on these strings. */
export const FIXTURE_PRODUCT_MAPPINGS: readonly ProductCapabilityMapping[] = [
  {
    productId: 'product:core-free',
    grants: buildCoreFreeDefinitions().map((c) => ({
      key: c.key,
      scope: 'user' as const,
      subjectId: null,
      value: true,
      expiresAt: null
    }))
  },
  {
    productId: 'product:production-pro-fixture',
    grants: [
      ...buildCoreFreeDefinitions().map((c) => ({
        key: c.key,
        scope: 'user' as const,
        subjectId: null,
        value: true as boolean | number,
        expiresAt: null
      })),
      {
        key: STAGE_MULTI_PROFILE_CAPABILITY,
        scope: 'user',
        subjectId: null,
        value: true,
        expiresAt: null
      },
      {
        key: NDI_INTEGRATION_CAPABILITY,
        scope: 'user',
        subjectId: null,
        value: true,
        expiresAt: null
      },
      {
        key: MIDI_INTEGRATION_CAPABILITY,
        scope: 'user',
        subjectId: null,
        value: true,
        expiresAt: null
      },
      {
        key: LIGHTING_INTEGRATION_CAPABILITY,
        scope: 'user',
        subjectId: null,
        value: true,
        expiresAt: null
      },
      {
        key: TIMECODE_CUES_INTEGRATION_CAPABILITY,
        scope: 'user',
        subjectId: null,
        value: true,
        expiresAt: null
      },
      {
        key: AUDIO_ROUTING_MULTICHANNEL_CAPABILITY,
        scope: 'user',
        subjectId: null,
        value: true,
        expiresAt: null
      },
      {
        key: 'outputs.stage.route_limit',
        scope: 'user',
        subjectId: null,
        value: 4,
        expiresAt: null
      },
      {
        key: 'ai.remote.allowance',
        scope: 'user',
        subjectId: null,
        value: 100,
        expiresAt: null
      }
    ]
  }
]

/**
 * Merge a downloaded catalogue onto the compiled baseline.
 * Core Free definitions always win; unknown future fields on entries are ignored by typing.
 */
export function mergeCatalogueWithCoreBaseline(
  downloaded: CapabilityCatalogue | null | undefined
): CapabilityCatalogue {
  const baseline = buildCapabilityCatalogue()
  if (!downloaded || typeof downloaded !== 'object') return baseline

  const byKey = new Map<string, CapabilityDefinition>()
  for (const c of baseline.capabilities) byKey.set(c.key, c)

  const incoming = Array.isArray(downloaded.capabilities) ? downloaded.capabilities : []
  for (const entry of incoming) {
    if (!entry || typeof entry.key !== 'string') continue
    if (entry.coreFree === true || byKey.get(entry.key)?.coreFree) {
      // Never replace Core Free with a reduced downloaded entry.
      const core =
        byKey.get(entry.key) ?? buildCoreFreeDefinitions().find((c) => c.key === entry.key)
      if (core) byKey.set(entry.key, core)
      continue
    }
    byKey.set(entry.key, {
      key: entry.key,
      valueKind:
        entry.valueKind === 'quantity' || entry.valueKind === 'consumable'
          ? entry.valueKind
          : 'boolean',
      scopes: Array.isArray(entry.scopes) && entry.scopes.length > 0 ? entry.scopes : ['user'],
      coreFree: false,
      clientVersionMin: entry.clientVersionMin ?? null,
      clientVersionMax: entry.clientVersionMax ?? null,
      unavailableBehaviour:
        entry.unavailableBehaviour === 'hide' || entry.unavailableBehaviour === 'degrade'
          ? entry.unavailableBehaviour
          : 'deny',
      description: typeof entry.description === 'string' ? entry.description : entry.key
    })
  }

  // Ensure every Core Free key remains present.
  for (const core of buildCoreFreeDefinitions()) {
    byKey.set(core.key, core)
  }

  return {
    formatVersion: CAPABILITY_CATALOGUE_FORMAT_VERSION,
    label:
      typeof downloaded.label === 'string' && downloaded.label ? downloaded.label : baseline.label,
    capabilities: Array.from(byKey.values())
  }
}
