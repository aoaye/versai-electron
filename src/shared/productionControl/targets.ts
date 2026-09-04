import type {
  ProductionCommandDefinition,
  ProductionCommandFailure,
  ProductionStateSnapshot,
  ProductionTargetKind,
  ProductionTargetRef
} from './types'

export type TargetResolveResult =
  | { ok: true; target: ProductionTargetRef }
  | {
      ok: false
      failure: Pick<ProductionCommandFailure, 'kind' | 'code' | 'message'>
    }

function knownIds(
  snapshot: ProductionStateSnapshot,
  kind: ProductionTargetKind
): readonly string[] {
  switch (kind) {
    case 'agenda_item':
      return snapshot.agendaItemIds
    case 'slide':
      return Object.values(snapshot.slideIdsByItem).flat()
    case 'output':
      return snapshot.outputIds
    case 'timer':
      return snapshot.timerIds
    case 'section':
      return snapshot.sectionIds
    case 'service_run':
      return snapshot.serviceRunId ? [snapshot.serviceRunId] : []
    case 'none':
      return []
  }
}

/**
 * Resolve a target against authoritative application state.
 * Stale / missing ids fail closed with kind `target`.
 */
export function resolveProductionTarget(
  target: ProductionTargetRef,
  allowedKinds: readonly ProductionTargetKind[],
  snapshot: ProductionStateSnapshot
): TargetResolveResult {
  if (!allowedKinds.includes(target.kind)) {
    return {
      ok: false,
      failure: {
        kind: 'target',
        code: 'target_kind_not_allowed',
        message: `Target kind ${target.kind} is not allowed for this command`
      }
    }
  }

  if (target.kind === 'none') {
    if (target.id != null) {
      return {
        ok: false,
        failure: {
          kind: 'validation',
          code: 'target_none_must_be_null',
          message: 'Target kind none must not carry an id'
        }
      }
    }
    return { ok: true, target }
  }

  if (target.id == null || target.id.length === 0) {
    return {
      ok: false,
      failure: {
        kind: 'target',
        code: 'target_id_required',
        message: `Target kind ${target.kind} requires an id`
      }
    }
  }

  const ids = knownIds(snapshot, target.kind)
  if (!ids.includes(target.id)) {
    return {
      ok: false,
      failure: {
        kind: 'target',
        code: 'target_stale_or_missing',
        message: `Target ${target.kind}:${target.id} is not present in current state`
      }
    }
  }

  return { ok: true, target }
}

export function commandAllowsTarget(
  definition: ProductionCommandDefinition,
  target: ProductionTargetRef
): boolean {
  return definition.targetKinds.includes(target.kind)
}
