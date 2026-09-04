/**
 * Canonical Companion / Stream Deck (via Companion) mapping manifest (VRS-233).
 * Action and feedback IDs are stable production-control registry IDs — do not invent aliases.
 */

import { PRODUCTION_CONTROL_REGISTRY_VERSION } from '../productionControl/types'

export const COMPANION_MANIFEST_VERSION = 1 as const
export const COMPANION_MODULE_ID = 'versai-local-control' as const

export type CompanionActionKind = 'command'
export type CompanionFeedbackKind = 'event'
export type CompanionPageId = 'nav' | 'emergency' | 'agenda' | 'timers' | 'status' | 'admin'

export interface CompanionActionDef {
  id: string
  kind: CompanionActionKind
  title: string
  description: string
  /** Production-control command id (stable). */
  commandId: string
  defaultTargetKind: 'none' | 'agenda_item' | 'slide' | 'section' | 'timer' | 'output'
  /** When true, omit from the default Stream Deck reference page. */
  advanced?: boolean
  /** Required local-control scope for the action. */
  requiredScope: 'observe' | 'presentation' | 'timers_messages' | 'automation_admin' | 'tests'
}

export interface CompanionFeedbackDef {
  id: string
  kind: CompanionFeedbackKind
  title: string
  /** Production-control event id (stable). */
  eventId: string
  variableId: string
}

export interface CompanionVariableDef {
  id: string
  title: string
  eventId: string
}

export interface CompanionPresetDef {
  id: string
  page: CompanionPageId
  title: string
  /** Omit for feedback/status-only buttons (no press action). */
  actionId?: string
  feedbackId?: string
  text?: string
}

export interface CompanionManifest {
  version: typeof COMPANION_MANIFEST_VERSION
  moduleId: typeof COMPANION_MODULE_ID
  registryVersion: typeof PRODUCTION_CONTROL_REGISTRY_VERSION
  label: string
  protocolVersion: 1
  defaultPort: 18981
  wsPath: '/ws'
  /** Stream Deck is supported only through Bitfocus Companion — never claim a native plugin. */
  streamDeckNativePlugin: false
  actions: readonly CompanionActionDef[]
  feedbacks: readonly CompanionFeedbackDef[]
  variables: readonly CompanionVariableDef[]
  presets: readonly CompanionPresetDef[]
}

export function buildCompanionManifestV1(): CompanionManifest {
  const feedbacks: CompanionFeedbackDef[] = [
    {
      id: 'feedback.output_mode',
      kind: 'event',
      title: 'Output mode',
      eventId: 'feedback.output_mode',
      variableId: 'output_mode'
    },
    {
      id: 'feedback.live_item_id',
      kind: 'event',
      title: 'Live item',
      eventId: 'feedback.live_item_id',
      variableId: 'live_item_id'
    },
    {
      id: 'feedback.live_slide_id',
      kind: 'event',
      title: 'Live slide',
      eventId: 'feedback.live_slide_id',
      variableId: 'live_slide_id'
    },
    {
      id: 'feedback.preview_item_id',
      kind: 'event',
      title: 'Preview item',
      eventId: 'feedback.preview_item_id',
      variableId: 'preview_item_id'
    },
    {
      id: 'feedback.automation_available',
      kind: 'event',
      title: 'Automation available',
      eventId: 'feedback.automation_available',
      variableId: 'automation_available'
    },
    {
      id: 'feedback.service_time_us',
      kind: 'event',
      title: 'Service time (µs)',
      eventId: 'feedback.service_time_us',
      variableId: 'service_time_us'
    }
  ]

  const actions: CompanionActionDef[] = [
    {
      id: 'live.take',
      kind: 'command',
      title: 'Take',
      description: 'Promote Preview to Live',
      commandId: 'live.take',
      defaultTargetKind: 'none',
      requiredScope: 'presentation'
    },
    {
      id: 'live.next',
      kind: 'command',
      title: 'Next',
      description: 'Advance Live slide',
      commandId: 'live.next',
      defaultTargetKind: 'none',
      requiredScope: 'presentation'
    },
    {
      id: 'live.previous',
      kind: 'command',
      title: 'Previous',
      description: 'Previous Live slide',
      commandId: 'live.previous',
      defaultTargetKind: 'none',
      requiredScope: 'presentation'
    },
    {
      id: 'live.clear',
      kind: 'command',
      title: 'Clear',
      description: 'Emergency clear',
      commandId: 'live.clear',
      defaultTargetKind: 'none',
      requiredScope: 'presentation'
    },
    {
      id: 'live.blackout',
      kind: 'command',
      title: 'Blackout',
      description: 'Emergency blackout',
      commandId: 'live.blackout',
      defaultTargetKind: 'none',
      requiredScope: 'presentation'
    },
    {
      id: 'live.logo',
      kind: 'command',
      title: 'Logo',
      description: 'Emergency logo',
      commandId: 'live.logo',
      defaultTargetKind: 'none',
      requiredScope: 'presentation'
    },
    {
      id: 'live.preview',
      kind: 'command',
      title: 'Preview',
      description: 'Load selection into Preview',
      commandId: 'live.preview',
      defaultTargetKind: 'agenda_item',
      requiredScope: 'presentation',
      advanced: true
    },
    {
      id: 'live.hot_take',
      kind: 'command',
      title: 'Hot take',
      description: 'Take a target directly to Live',
      commandId: 'live.hot_take',
      defaultTargetKind: 'slide',
      requiredScope: 'presentation',
      advanced: true
    },
    {
      id: 'agenda.select_item',
      kind: 'command',
      title: 'Select item',
      description: 'Select agenda item for Preview',
      commandId: 'agenda.select_item',
      defaultTargetKind: 'agenda_item',
      requiredScope: 'presentation'
    },
    {
      id: 'agenda.select_section',
      kind: 'command',
      title: 'Select section',
      description: 'Select service-flow section',
      commandId: 'agenda.select_section',
      defaultTargetKind: 'section',
      requiredScope: 'presentation'
    },
    {
      id: 'timer.start',
      kind: 'command',
      title: 'Start timer',
      description: 'Start a stage timer',
      commandId: 'timer.start',
      defaultTargetKind: 'timer',
      requiredScope: 'timers_messages'
    },
    {
      id: 'timer.stop',
      kind: 'command',
      title: 'Stop timer',
      description: 'Stop a stage timer',
      commandId: 'timer.stop',
      defaultTargetKind: 'timer',
      requiredScope: 'timers_messages'
    },
    {
      id: 'service.start',
      kind: 'command',
      title: 'Start service',
      description: 'Start a service run (admin)',
      commandId: 'service.start',
      defaultTargetKind: 'none',
      requiredScope: 'automation_admin',
      advanced: true
    },
    {
      id: 'service.end',
      kind: 'command',
      title: 'End service',
      description: 'End the active service run (admin)',
      commandId: 'service.end',
      defaultTargetKind: 'none',
      requiredScope: 'automation_admin',
      advanced: true
    }
  ]

  const variables: CompanionVariableDef[] = feedbacks.map((f) => ({
    id: f.variableId,
    title: f.title,
    eventId: f.eventId
  }))

  const presets: CompanionPresetDef[] = [
    { id: 'preset.take', page: 'nav', title: 'Take', actionId: 'live.take', text: 'TAKE' },
    { id: 'preset.next', page: 'nav', title: 'Next', actionId: 'live.next', text: 'NEXT' },
    { id: 'preset.prev', page: 'nav', title: 'Previous', actionId: 'live.previous', text: 'PREV' },
    {
      id: 'preset.clear',
      page: 'emergency',
      title: 'Clear',
      actionId: 'live.clear',
      feedbackId: 'feedback.output_mode',
      text: 'CLEAR'
    },
    {
      id: 'preset.black',
      page: 'emergency',
      title: 'Blackout',
      actionId: 'live.blackout',
      feedbackId: 'feedback.output_mode',
      text: 'BLACK'
    },
    {
      id: 'preset.logo',
      page: 'emergency',
      title: 'Logo',
      actionId: 'live.logo',
      feedbackId: 'feedback.output_mode',
      text: 'LOGO'
    },
    {
      id: 'preset.select_item',
      page: 'agenda',
      title: 'Select item',
      actionId: 'agenda.select_item',
      text: 'ITEM'
    },
    {
      id: 'preset.select_section',
      page: 'agenda',
      title: 'Select section',
      actionId: 'agenda.select_section',
      text: 'SECT'
    },
    {
      id: 'preset.timer_start',
      page: 'timers',
      title: 'Start timer',
      actionId: 'timer.start',
      text: 'T-GO'
    },
    {
      id: 'preset.timer_stop',
      page: 'timers',
      title: 'Stop timer',
      actionId: 'timer.stop',
      text: 'T-STOP'
    },
    {
      id: 'preset.status_output',
      page: 'status',
      title: 'Output status',
      feedbackId: 'feedback.output_mode',
      text: '$(versai:output_mode)'
    }
  ]

  return {
    version: COMPANION_MANIFEST_VERSION,
    moduleId: COMPANION_MODULE_ID,
    registryVersion: PRODUCTION_CONTROL_REGISTRY_VERSION,
    label: 'VersAI Local Control',
    protocolVersion: 1,
    defaultPort: 18981,
    wsPath: '/ws',
    streamDeckNativePlugin: false,
    actions,
    feedbacks,
    variables,
    presets
  }
}

/** Actions that belong on the default reference Stream Deck page set. */
export function companionReferenceActions(
  manifest: CompanionManifest = buildCompanionManifestV1()
): readonly CompanionActionDef[] {
  return manifest.actions.filter((a) => !a.advanced)
}
