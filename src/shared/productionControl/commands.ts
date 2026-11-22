import type {
  ProductionCommandDefinition,
  ProductionEventDefinition,
  ProductionParamField,
  ProductionQueryDefinition
} from './types'

function field(
  name: string,
  type: ProductionParamField['type'],
  required: boolean,
  description: string,
  enumValues?: readonly string[]
): ProductionParamField {
  return { name, type, required, description, ...(enumValues ? { enumValues } : {}) }
}

/** v1 production commands adapted from VRS-094 domain actions / Core Free live controls. */
export function buildV1ProductionCommands(): ProductionCommandDefinition[] {
  return [
    {
      id: 'live.preview',
      kind: 'command',
      title: 'Preview selection',
      description: 'Load an agenda item/slide into Preview without taking Live',
      params: [field('itemId', 'string', false, 'Agenda item id override')],
      targetKinds: ['agenda_item', 'slide', 'none'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'safe',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'live.take',
      kind: 'command',
      title: 'Take to Live',
      description: 'Promote the current Preview selection to Live outputs',
      params: [],
      targetKinds: ['none', 'slide', 'agenda_item'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'live_mutating',
      idempotency: 'required',
      repeatable: false,
      domainAction: 'take',
      emitsFacts: ['OPERATOR_ACTION', 'SLIDE_DISPLAYED', 'AGENDA_ITEM_DISPLAYED']
    },
    {
      id: 'live.next',
      kind: 'command',
      title: 'Next slide',
      description: 'Advance Live to the next slide',
      params: [],
      targetKinds: ['none'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'live_mutating',
      idempotency: 'optional',
      repeatable: true,
      domainAction: 'next',
      emitsFacts: ['OPERATOR_ACTION', 'SLIDE_DISPLAYED']
    },
    {
      id: 'live.previous',
      kind: 'command',
      title: 'Previous slide',
      description: 'Move Live to the previous slide',
      params: [],
      targetKinds: ['none'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'live_mutating',
      idempotency: 'optional',
      repeatable: true,
      domainAction: 'previous',
      emitsFacts: ['OPERATOR_ACTION', 'SLIDE_DISPLAYED']
    },
    {
      id: 'live.hot_take',
      kind: 'command',
      title: 'Hot take',
      description: 'Take a specific target directly to Live',
      params: [],
      targetKinds: ['slide', 'agenda_item'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'live_mutating',
      idempotency: 'required',
      repeatable: false,
      domainAction: 'hot-take',
      emitsFacts: ['OPERATOR_ACTION', 'SLIDE_DISPLAYED', 'AGENDA_ITEM_DISPLAYED']
    },
    {
      id: 'live.clear',
      kind: 'command',
      title: 'Clear',
      description: 'Emergency Clear output mode',
      params: [],
      targetKinds: ['none', 'output'],
      capabilityKey: 'core.live.clear',
      liveSafetyClass: 'live_mutating',
      idempotency: 'optional',
      repeatable: true,
      domainAction: 'clear',
      emitsFacts: ['OPERATOR_ACTION', 'OUTPUT_MODE_CHANGED']
    },
    {
      id: 'live.blackout',
      kind: 'command',
      title: 'Blackout',
      description: 'Emergency Blackout output mode',
      params: [],
      targetKinds: ['none', 'output'],
      capabilityKey: 'core.live.blackout',
      liveSafetyClass: 'live_mutating',
      idempotency: 'optional',
      repeatable: true,
      domainAction: 'blackout',
      emitsFacts: ['OPERATOR_ACTION', 'OUTPUT_MODE_CHANGED']
    },
    {
      id: 'live.logo',
      kind: 'command',
      title: 'Logo',
      description: 'Emergency Logo output mode',
      params: [],
      targetKinds: ['none', 'output'],
      capabilityKey: 'core.live.logo',
      liveSafetyClass: 'live_mutating',
      idempotency: 'optional',
      repeatable: true,
      domainAction: 'logo',
      emitsFacts: ['OPERATOR_ACTION', 'OUTPUT_MODE_CHANGED']
    },
    {
      id: 'live.freeze',
      kind: 'command',
      title: 'Freeze',
      description: 'Hold on-air output snapshot',
      params: [],
      targetKinds: ['none', 'output'],
      capabilityKey: 'core.live.freeze',
      liveSafetyClass: 'live_mutating',
      idempotency: 'optional',
      repeatable: true,
      domainAction: 'freeze',
      emitsFacts: ['OPERATOR_ACTION', 'OUTPUT_MODE_CHANGED']
    },
    {
      id: 'agenda.select_item',
      kind: 'command',
      title: 'Select agenda item',
      description: 'Select an agenda item for Preview',
      params: [],
      targetKinds: ['agenda_item'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'safe',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'agenda.select_section',
      kind: 'command',
      title: 'Select section',
      description: 'Select a service-flow section',
      params: [],
      targetKinds: ['section'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'safe',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'timer.start',
      kind: 'command',
      title: 'Start timer',
      description: 'Start a stage timer',
      params: [field('durationSec', 'number', false, 'Optional duration override in seconds')],
      targetKinds: ['timer'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'safe',
      idempotency: 'optional',
      repeatable: true,
      domainAction: 'stage-timer',
      emitsFacts: ['OPERATOR_ACTION']
    },
    {
      id: 'timer.stop',
      kind: 'command',
      title: 'Stop timer',
      description: 'Stop a stage timer',
      params: [],
      targetKinds: ['timer'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'safe',
      idempotency: 'optional',
      repeatable: true,
      domainAction: 'stage-timer',
      emitsFacts: ['OPERATOR_ACTION']
    },
    {
      id: 'service.start',
      kind: 'command',
      title: 'Start service run',
      description: 'Explicitly start a service run boundary',
      params: [field('title', 'string', false, 'Optional run title')],
      targetKinds: ['none'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'admin',
      idempotency: 'required',
      repeatable: false,
      domainAction: 'start-service',
      emitsFacts: ['OPERATOR_ACTION', 'SERVICE_STARTED']
    },
    {
      id: 'service.end',
      kind: 'command',
      title: 'End service run',
      description: 'Explicitly end the active service run',
      params: [],
      targetKinds: ['service_run', 'none'],
      capabilityKey: 'core.live.manual_navigation',
      liveSafetyClass: 'admin',
      idempotency: 'required',
      repeatable: false,
      domainAction: 'end-service',
      emitsFacts: ['OPERATOR_ACTION', 'SERVICE_ENDED']
    },
    {
      id: 'lighting.apply_look',
      kind: 'command',
      title: 'Apply lighting look',
      description: 'Apply a named lighting look to configured endpoints (requires arm or test)',
      params: [field('lookId', 'string', true, 'Look id')],
      targetKinds: ['none'],
      capabilityKey: 'integration.lighting',
      liveSafetyClass: 'armed_only',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'lighting.blackout',
      kind: 'command',
      title: 'Lighting blackout',
      description: 'Zero all lighting endpoint channels (distinct from live.blackout)',
      params: [],
      targetKinds: ['none'],
      capabilityKey: 'integration.lighting',
      liveSafetyClass: 'armed_only',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'lighting.release',
      kind: 'command',
      title: 'Release lighting',
      description: 'Blackout and disarm lighting transmitters',
      params: [],
      targetKinds: ['none'],
      capabilityKey: 'integration.lighting',
      liveSafetyClass: 'armed_only',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'lighting.arm',
      kind: 'command',
      title: 'Arm lighting',
      description: 'Allow lighting looks to transmit',
      params: [],
      targetKinds: ['none'],
      capabilityKey: 'integration.lighting',
      liveSafetyClass: 'admin',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'lighting.disarm',
      kind: 'command',
      title: 'Disarm lighting',
      description: 'Stop allowing lighting looks to transmit',
      params: [],
      targetKinds: ['none'],
      capabilityKey: 'integration.lighting',
      liveSafetyClass: 'admin',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'lighting.test',
      kind: 'command',
      title: 'Test lighting look',
      description: 'Time-bounded test send; requires confirmed=true; blocked in Live unless armed',
      params: [
        field('lookId', 'string', true, 'Look id'),
        field('confirmed', 'boolean', true, 'Operator confirmation'),
        field('durationMs', 'number', false, 'Optional test duration (clamped to max 30s)')
      ],
      targetKinds: ['none'],
      capabilityKey: 'integration.lighting',
      liveSafetyClass: 'admin',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'cue.arm_sequence',
      kind: 'command',
      title: 'Arm cue sequence',
      description:
        'Explicitly arm a time-coded cue sequence for the current service run (enable ≠ armed)',
      params: [
        field('sequenceId', 'string', true, 'Sequence id'),
        field('serviceRunId', 'string', true, 'ACTIVE service run id binding')
      ],
      targetKinds: ['none', 'service_run'],
      capabilityKey: 'integration.timecode_cues',
      liveSafetyClass: 'admin',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'cue.disarm_sequence',
      kind: 'command',
      title: 'Disarm cue sequence',
      description: 'Disarm the active time-coded cue sequence; no further fires',
      params: [field('sequenceId', 'string', false, 'Sequence id; omit to disarm active')],
      targetKinds: ['none'],
      capabilityKey: 'integration.timecode_cues',
      liveSafetyClass: 'admin',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'cue.suspend',
      kind: 'command',
      title: 'Suspend cue chase',
      description:
        'Suspend armed cue evaluation (loss / manual override); manual ops remain intact',
      params: [],
      targetKinds: ['none'],
      capabilityKey: 'integration.timecode_cues',
      liveSafetyClass: 'admin',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'cue.resume',
      kind: 'command',
      title: 'Resume cue chase',
      description: 'Resume suspended cue evaluation; catch-up policy is none (MVP)',
      params: [],
      targetKinds: ['none'],
      capabilityKey: 'integration.timecode_cues',
      liveSafetyClass: 'admin',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    },
    {
      id: 'cue.cancel_remaining',
      kind: 'command',
      title: 'Cancel remaining cues',
      description: 'Cancel all not-yet-fired cues in the armed sequence',
      params: [field('sequenceId', 'string', false, 'Sequence id; omit to target active')],
      targetKinds: ['none'],
      capabilityKey: 'integration.timecode_cues',
      liveSafetyClass: 'admin',
      idempotency: 'optional',
      repeatable: true,
      domainAction: null,
      emitsFacts: []
    }
  ]
}

export function buildV1ProductionQueries(): ProductionQueryDefinition[] {
  return [
    {
      id: 'status.outputs',
      kind: 'query',
      title: 'Output status',
      description: 'Read-only snapshot of output mode and live/preview selection',
      params: [],
      capabilityKey: null,
      feedbackIds: [
        'feedback.output_mode',
        'feedback.live_item_id',
        'feedback.live_slide_id',
        'feedback.preview_item_id'
      ]
    },
    {
      id: 'status.automation',
      kind: 'query',
      title: 'Automation availability',
      description: 'Whether automation transports are healthy; manual remains independent',
      params: [],
      capabilityKey: null,
      feedbackIds: ['feedback.automation_available']
    },
    {
      id: 'status.service_clock',
      kind: 'query',
      title: 'Service clock',
      description: 'Current service time observation for armed cues',
      params: [],
      capabilityKey: null,
      feedbackIds: ['feedback.service_time_us']
    },
    {
      id: 'status.lighting',
      kind: 'query',
      title: 'Lighting status',
      description: 'Armed flag, phase, and last lighting error',
      params: [],
      capabilityKey: 'integration.lighting',
      feedbackIds: [
        'feedback.lighting_armed',
        'feedback.lighting_phase',
        'feedback.lighting_last_error'
      ]
    },
    {
      id: 'status.cues',
      kind: 'query',
      title: 'Cue scheduler status',
      description: 'Armed flag, phase, and last cue scheduler error',
      params: [],
      capabilityKey: 'integration.timecode_cues',
      feedbackIds: ['feedback.cue_armed', 'feedback.cue_phase', 'feedback.cue_last_error']
    }
  ]
}

export function buildV1ProductionEvents(): ProductionEventDefinition[] {
  return [
    {
      id: 'feedback.output_mode',
      kind: 'event',
      title: 'Output mode',
      description: 'Derived from outputStore / presentation state',
      derivedFromState: true
    },
    {
      id: 'feedback.live_item_id',
      kind: 'event',
      title: 'Live agenda item',
      description: 'Derived from presentation live item',
      derivedFromState: true
    },
    {
      id: 'feedback.live_slide_id',
      kind: 'event',
      title: 'Live slide',
      description: 'Derived from presentation live slide',
      derivedFromState: true
    },
    {
      id: 'feedback.preview_item_id',
      kind: 'event',
      title: 'Preview agenda item',
      description: 'Derived from presentation preview item',
      derivedFromState: true
    },
    {
      id: 'feedback.automation_available',
      kind: 'event',
      title: 'Automation available',
      description: 'Derived from automation health; false does not disable manual',
      derivedFromState: true
    },
    {
      id: 'feedback.service_time_us',
      kind: 'event',
      title: 'Service time (µs)',
      description: 'Derived from VRS-174 service clock owner',
      derivedFromState: true
    },
    {
      id: 'feedback.lighting_armed',
      kind: 'event',
      title: 'Lighting armed',
      description: 'Derived from lighting control arm state',
      derivedFromState: true
    },
    {
      id: 'feedback.lighting_phase',
      kind: 'event',
      title: 'Lighting phase',
      description: 'Derived from lighting runtime phase',
      derivedFromState: true
    },
    {
      id: 'feedback.lighting_last_error',
      kind: 'event',
      title: 'Lighting last error',
      description: 'Derived from lighting adapter/status error',
      derivedFromState: true
    },
    {
      id: 'feedback.cue_armed',
      kind: 'event',
      title: 'Cue sequence armed',
      description: 'Derived from timecode cue scheduler arm state',
      derivedFromState: true
    },
    {
      id: 'feedback.cue_phase',
      kind: 'event',
      title: 'Cue scheduler phase',
      description: 'Derived from timecode cue scheduler phase',
      derivedFromState: true
    },
    {
      id: 'feedback.cue_last_error',
      kind: 'event',
      title: 'Cue scheduler last error',
      description: 'Derived from cue scheduler status error',
      derivedFromState: true
    }
  ]
}
