import { z } from 'zod'

/** Where channel topology was observed. */
export type AudioTopologyProvenance = 'FILE' | 'CAPTURE_DEVICE'

/**
 * Operator / default channel roles.
 * Numbered defaults use CHANNEL_1 … CHANNEL_N when layout is unknown.
 */
export type AudioChannelRole =
  | 'MAIN_L'
  | 'MAIN_R'
  | 'CLICK'
  | 'CUE'
  | 'GUIDE'
  | 'STEM'
  | 'LTC'
  | 'UNKNOWN'
  | `CHANNEL_${number}`

export const AUDIO_CHANNEL_ROLE_VALUES = [
  'MAIN_L',
  'MAIN_R',
  'CLICK',
  'CUE',
  'GUIDE',
  'STEM',
  'LTC',
  'UNKNOWN'
] as const satisfies ReadonlyArray<Exclude<AudioChannelRole, `CHANNEL_${number}`>>

export type NamedAudioChannelRole = (typeof AUDIO_CHANNEL_ROLE_VALUES)[number]

/** Known layout tags when ffprobe / device reports a standard mapping. */
export type StandardChannelLayout =
  | 'mono'
  | 'stereo'
  | '2.1'
  | '3.0'
  | '4.0'
  | '5.0'
  | '5.1'
  | '7.1'
  | 'unknown'

export interface AudioChannelDescriptor {
  /** Stable id for the session or media row (not a mute/solo flag). */
  id: string
  /** 0-based order in the source interleaved buffer / stream. */
  index: number
  /** Operator-visible label (editable). */
  name: string
  /** Original container / driver name when known. */
  originalName: string | null
  role: AudioChannelRole
}

export interface AudioTopology {
  channelCount: number
  /** Channel order matches source order (index ascending). */
  channels: AudioChannelDescriptor[]
  /** Standard layout tag when known; null when unknown/nonstandard. */
  layout: string | null
  layoutKnown: boolean
  sampleRate: number | null
  sampleFormat: string | null
  durationSeconds: number | null
  sampleCount: number | null
  provenance: AudioTopologyProvenance
  /** Set after file replace / capability change until operator remaps. */
  remapNeeded: boolean
  /** Human-readable warning for unknown layouts or partial probe. */
  warning: string | null
}

export const audioChannelRoleSchema = z.union([
  z.enum(AUDIO_CHANNEL_ROLE_VALUES),
  z.string().regex(/^CHANNEL_\d+$/)
])

export const audioChannelDescriptorSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().nonnegative(),
  name: z.string(),
  originalName: z.string().nullable(),
  role: audioChannelRoleSchema
})

export const audioTopologySchema = z.object({
  channelCount: z.number().int().positive(),
  channels: z.array(audioChannelDescriptorSchema),
  layout: z.string().nullable(),
  layoutKnown: z.boolean(),
  sampleRate: z.number().positive().nullable(),
  sampleFormat: z.string().nullable(),
  durationSeconds: z.number().nonnegative().nullable(),
  sampleCount: z.number().int().nonnegative().nullable(),
  provenance: z.enum(['FILE', 'CAPTURE_DEVICE']),
  remapNeeded: z.boolean(),
  warning: z.string().nullable()
})

export type AudioTopologyPersisted = z.infer<typeof audioTopologySchema>

/** Zod infers CHANNEL_* roles as string; cast back to the domain union after validation. */
export function asAudioTopology(value: AudioTopologyPersisted): AudioTopology {
  return value as AudioTopology
}

const KNOWN_LAYOUTS = new Set<string>([
  'mono',
  'stereo',
  '2.1',
  '3.0',
  '4.0',
  '5.0',
  '5.1',
  '5.1(side)',
  '6.1',
  '7.1',
  '7.1(wide)',
  'quad',
  'hexagonal',
  'octagonal'
])

export function defaultChannelRole(index: number, channelCount: number): AudioChannelRole {
  if (channelCount === 1) return 'MAIN_L'
  if (channelCount === 2) return index === 0 ? 'MAIN_L' : 'MAIN_R'
  return `CHANNEL_${index + 1}`
}

export function defaultChannelName(index: number, channelCount: number): string {
  if (channelCount === 1) return 'Main'
  if (channelCount === 2) return index === 0 ? 'Main L' : 'Main R'
  return `Channel ${index + 1}`
}

export function isKnownChannelLayout(layout: string | null | undefined): boolean {
  if (!layout) return false
  return KNOWN_LAYOUTS.has(layout.trim().toLowerCase())
}

export function buildNumberedChannels(
  channelCount: number,
  idPrefix: string,
  options?: { originalNames?: Array<string | null> }
): AudioChannelDescriptor[] {
  const channels: AudioChannelDescriptor[] = []
  for (let i = 0; i < channelCount; i++) {
    channels.push({
      id: `${idPrefix}:ch${i}`,
      index: i,
      name: defaultChannelName(i, channelCount),
      originalName: options?.originalNames?.[i] ?? null,
      role: defaultChannelRole(i, channelCount)
    })
  }
  return channels
}

export function createAudioTopology(input: {
  channelCount: number
  provenance: AudioTopologyProvenance
  idPrefix: string
  layout?: string | null
  sampleRate?: number | null
  sampleFormat?: string | null
  durationSeconds?: number | null
  sampleCount?: number | null
  originalNames?: Array<string | null>
  remapNeeded?: boolean
  warning?: string | null
}): AudioTopology {
  const layout = input.layout?.trim() || null
  const layoutKnown = isKnownChannelLayout(layout)
  const warning =
    input.warning ??
    (layoutKnown || input.channelCount <= 2
      ? null
      : 'Nonstandard or unknown channel layout — channels are numbered; assign roles before routing.')

  return {
    channelCount: input.channelCount,
    channels: buildNumberedChannels(input.channelCount, input.idPrefix, {
      originalNames: input.originalNames
    }),
    layout: layoutKnown ? layout!.toLowerCase() : layout,
    layoutKnown,
    sampleRate: input.sampleRate ?? null,
    sampleFormat: input.sampleFormat ?? null,
    durationSeconds: input.durationSeconds ?? null,
    sampleCount: input.sampleCount ?? null,
    provenance: input.provenance,
    remapNeeded: input.remapNeeded ?? false,
    warning
  }
}

/** Compact summary suitable for AudioDeviceInfo. */
export interface AudioTopologySummary {
  channelCount: number
  layout: string | null
  layoutKnown: boolean
  sampleRate: number | null
  remapNeeded: boolean
  warning: string | null
}

export function summarizeAudioTopology(topology: AudioTopology): AudioTopologySummary {
  return {
    channelCount: topology.channelCount,
    layout: topology.layout,
    layoutKnown: topology.layoutKnown,
    sampleRate: topology.sampleRate,
    remapNeeded: topology.remapNeeded,
    warning: topology.warning
  }
}

export function serializeAudioTopology(topology: AudioTopology): string {
  return JSON.stringify(audioTopologySchema.parse(topology))
}

export function parseAudioTopologyJson(json: string | null | undefined): AudioTopology | null {
  if (!json) return null
  try {
    const parsed: unknown = JSON.parse(json)
    const result = audioTopologySchema.safeParse(parsed)
    return result.success ? asAudioTopology(result.data) : null
  } catch {
    return null
  }
}

/**
 * Fingerprint of topology structure (count, order, roles, labels) for invalidation checks.
 * Does not include sample clocks.
 */
export function audioTopologyFingerprint(topology: AudioTopology): string {
  const payload = topology.channels
    .map((ch) => `${ch.index}:${ch.id}:${ch.role}:${ch.name}`)
    .join('|')
  return `${topology.channelCount}|${topology.layout ?? ''}|${payload}`
}

/**
 * When content fingerprint or device capability changes, mark remapping required
 * and reset operator roles/labels to numbered defaults (preserve channel count/order/clock).
 */
export function invalidateAudioTopologyForRemap(topology: AudioTopology): AudioTopology {
  const reset = buildNumberedChannels(topology.channelCount, 'remap', {
    originalNames: topology.channels.map((ch) => ch.originalName)
  })
  return {
    ...topology,
    channels: reset.map((ch, i) => ({
      ...ch,
      id: topology.channels[i]?.id ?? ch.id,
      originalName: topology.channels[i]?.originalName ?? ch.originalName
    })),
    remapNeeded: true,
    warning:
      topology.warning ??
      'Source changed — channel labels and roles were reset. Remap before committing Live routing.'
  }
}

/** True when stored fingerprint no longer matches the probed file/device identity. */
export function isTopologyStale(
  storedFingerprint: string | null | undefined,
  currentFingerprint: string | null | undefined
): boolean {
  if (!currentFingerprint) return false
  // Missing prior fingerprint with a new one means prior operator labels (if any) must remap.
  if (!storedFingerprint) return true
  return storedFingerprint !== currentFingerprint
}

/**
 * Merge operator label/role edits onto a freshly probed topology when channel count matches.
 * Returns remapNeeded topology when counts diverge.
 */
export function mergeOperatorChannelEdits(
  probed: AudioTopology,
  previous: AudioTopology | null
): AudioTopology {
  if (!previous) return probed
  if (previous.channelCount !== probed.channelCount) {
    return invalidateAudioTopologyForRemap(probed)
  }
  return {
    ...probed,
    remapNeeded: previous.remapNeeded || probed.remapNeeded,
    channels: probed.channels.map((ch, i) => {
      const prior = previous.channels[i]
      if (!prior) return ch
      return {
        ...ch,
        id: prior.id || ch.id,
        name: prior.name || ch.name,
        role: prior.role || ch.role,
        originalName: ch.originalName ?? prior.originalName
      }
    })
  }
}

export function updateChannelLabel(
  topology: AudioTopology,
  channelId: string,
  name: string
): AudioTopology {
  return {
    ...topology,
    channels: topology.channels.map((ch) => (ch.id === channelId ? { ...ch, name } : ch)),
    remapNeeded: false
  }
}

export function updateChannelRole(
  topology: AudioTopology,
  channelId: string,
  role: AudioChannelRole
): AudioTopology {
  return {
    ...topology,
    channels: topology.channels.map((ch) => (ch.id === channelId ? { ...ch, role } : ch)),
    remapNeeded: false
  }
}
