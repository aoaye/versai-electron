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
    }
  ]
}
