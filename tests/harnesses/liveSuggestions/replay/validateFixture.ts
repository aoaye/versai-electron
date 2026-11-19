import {
  LIVE_SCRIPTURE_E2E_FIXTURE_VERSION,
  LIVE_SCRIPTURE_SCENARIO_CLASSES,
  type LiveScriptureFixtureBundle,
  type LiveScriptureFixtureCase,
  type LiveScriptureReplayEvent,
  type LiveScriptureScenarioClass
} from './types'

export class LiveScriptureFixtureValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LiveScriptureFixtureValidationError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value != null && !Array.isArray(value)
}

function assertScenarioClass(value: unknown): LiveScriptureScenarioClass {
  if (
    typeof value === 'string' &&
    (LIVE_SCRIPTURE_SCENARIO_CLASSES as readonly string[]).includes(value)
  ) {
    return value as LiveScriptureScenarioClass
  }
  throw new LiveScriptureFixtureValidationError(`Invalid scenarioClass: ${String(value)}`)
}

function parseEvent(raw: unknown, caseId: string, index: number): LiveScriptureReplayEvent {
  if (!isRecord(raw)) {
    throw new LiveScriptureFixtureValidationError(`${caseId}: event[${index}] must be an object`)
  }
  if (typeof raw.tMs !== 'number' || !Number.isFinite(raw.tMs)) {
    throw new LiveScriptureFixtureValidationError(`${caseId}: event[${index}].tMs must be finite`)
  }
  if (raw.kind === 'snapshot') {
    if (!isRecord(raw.snapshot)) {
      throw new LiveScriptureFixtureValidationError(`${caseId}: event[${index}].snapshot required`)
    }
    return raw as LiveScriptureReplayEvent
  }
  if (raw.kind === 'operator') {
    const type = raw.type
    if (
      type !== 'accept' &&
      type !== 'dismiss' &&
      type !== 'ignore' &&
      type !== 'freeze' &&
      type !== 'unfreeze'
    ) {
      throw new LiveScriptureFixtureValidationError(
        `${caseId}: event[${index}].type invalid operator type`
      )
    }
    return {
      tMs: raw.tMs,
      kind: 'operator',
      type,
      refId: typeof raw.refId === 'string' ? raw.refId : undefined
    }
  }
  throw new LiveScriptureFixtureValidationError(`${caseId}: event[${index}].kind unsupported`)
}

function parseCase(raw: unknown): LiveScriptureFixtureCase {
  if (!isRecord(raw)) {
    throw new LiveScriptureFixtureValidationError('case must be an object')
  }
  if (typeof raw.id !== 'string' || raw.id.length === 0) {
    throw new LiveScriptureFixtureValidationError('case.id required')
  }
  if (raw.entryMode !== 'snapshots') {
    throw new LiveScriptureFixtureValidationError(`${raw.id}: entryMode must be snapshots in v1`)
  }
  if (raw.split !== 'development' && raw.split !== 'held-out') {
    throw new LiveScriptureFixtureValidationError(`${raw.id}: split must be development|held-out`)
  }
  if (!isRecord(raw.expected) || !Array.isArray(raw.expected.usefulWindows)) {
    throw new LiveScriptureFixtureValidationError(`${raw.id}: expected.usefulWindows required`)
  }
  if (!isRecord(raw.expected.factualOutcome) || raw.expected.factualOutcome.liveRefId !== null) {
    throw new LiveScriptureFixtureValidationError(
      `${raw.id}: expected.factualOutcome.liveRefId must be null`
    )
  }
  if (!isRecord(raw.retrievalByQuery)) {
    throw new LiveScriptureFixtureValidationError(`${raw.id}: retrievalByQuery required`)
  }
  if (!Array.isArray(raw.events) || raw.events.length === 0) {
    throw new LiveScriptureFixtureValidationError(`${raw.id}: events required`)
  }

  return {
    id: raw.id,
    description: typeof raw.description === 'string' ? raw.description : '',
    scenarioClass: assertScenarioClass(raw.scenarioClass),
    split: raw.split,
    entryMode: 'snapshots',
    events: raw.events.map((event, index) => parseEvent(event, raw.id as string, index)),
    expected: raw.expected as unknown as LiveScriptureFixtureCase['expected'],
    retrievalByQuery:
      raw.retrievalByQuery as unknown as LiveScriptureFixtureCase['retrievalByQuery']
  }
}

export function parseLiveScriptureFixtureBundle(raw: unknown): LiveScriptureFixtureBundle {
  if (!isRecord(raw)) {
    throw new LiveScriptureFixtureValidationError('fixture bundle must be an object')
  }
  if (raw.version !== LIVE_SCRIPTURE_E2E_FIXTURE_VERSION) {
    throw new LiveScriptureFixtureValidationError(
      `Unsupported fixture version: ${String(raw.version)}`
    )
  }
  if (!isRecord(raw.provenance)) {
    throw new LiveScriptureFixtureValidationError('provenance required')
  }
  const source = raw.provenance.source
  if (source !== 'synthetic' && source !== 'consented-local' && source !== 'redacted') {
    throw new LiveScriptureFixtureValidationError('provenance.source invalid')
  }
  if (
    typeof raw.provenance.description !== 'string' ||
    typeof raw.provenance.createdAt !== 'string'
  ) {
    throw new LiveScriptureFixtureValidationError('provenance.description/createdAt required')
  }
  if (!Array.isArray(raw.cases) || raw.cases.length === 0) {
    throw new LiveScriptureFixtureValidationError('cases required')
  }

  return {
    version: LIVE_SCRIPTURE_E2E_FIXTURE_VERSION,
    provenance: {
      source,
      description: raw.provenance.description,
      createdAt: raw.provenance.createdAt,
      licence: typeof raw.provenance.licence === 'string' ? raw.provenance.licence : undefined
    },
    cases: raw.cases.map(parseCase)
  }
}
