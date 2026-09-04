/**
 * Assignment supersession resolver (VRS-278).
 *
 * `SpeakerAssignment` (VRS-277) is append-only. Every correction inserts a new
 * row with `supersedesAssignmentId` pointing at the row it replaces, so the
 * historical chain outlives edits and citations from older versions stay
 * resolvable. Consumers that want "what is the assignment right now?" need to
 * walk to the tip of the chain — that walk lives here so review UI, archive
 * detail, and downstream derivative stores share one mental model.
 *
 * Rules:
 *   - A CURRENT assignment is one that no other assignment supersedes.
 *   - `resolveCurrentAssignments` returns the tip rows in insertion order.
 *   - Cluster + turn lookups only match tip assignments (never a superseded
 *     row), keyed by scope so a `TURN` correction of a `CLUSTER` assignment
 *     surfaces as the current attribution for that specific turn.
 *   - Undo replays a superseded row by inserting a new correction that carries
 *     the older row's participant back to the tip — this module never mutates.
 *
 * This module is pure — no DB, no IPC. Renderer + main both import it.
 */

import type { SpeakerAssignment } from './speakerAssignment'

/**
 * Return only the tip (CURRENT) rows from a set of assignments. Insertion
 * order (as passed in) is preserved among survivors so callers can compose
 * with database `ORDER BY created_at` results.
 */
export function resolveCurrentAssignments(
  assignments: readonly SpeakerAssignment[]
): SpeakerAssignment[] {
  const supersededIds = new Set<string>()
  for (const assignment of assignments) {
    if (assignment.supersedesAssignmentId) {
      supersededIds.add(assignment.supersedesAssignmentId)
    }
  }
  return assignments.filter((a) => !supersededIds.has(a.id))
}

/**
 * Resolve the current CLUSTER-scope assignment for a given cluster, if any.
 * Returns `null` when no tip assignment points at that cluster.
 */
export function resolveClusterAssignment(
  assignments: readonly SpeakerAssignment[],
  speakerClusterId: string
): SpeakerAssignment | null {
  if (!speakerClusterId) return null
  const current = resolveCurrentAssignments(assignments)
  for (let i = current.length - 1; i >= 0; i -= 1) {
    const assignment = current[i]!
    if (assignment.scope === 'CLUSTER' && assignment.speakerClusterId === speakerClusterId) {
      return assignment
    }
  }
  return null
}

/**
 * Resolve the current TURN-scope assignment for a turn, if any. TURN scope
 * always wins over CLUSTER scope — a per-turn override is by construction the
 * more specific attribution.
 */
export function resolveTurnAssignment(
  assignments: readonly SpeakerAssignment[],
  speakerTurnId: string
): SpeakerAssignment | null {
  if (!speakerTurnId) return null
  const current = resolveCurrentAssignments(assignments)
  for (let i = current.length - 1; i >= 0; i -= 1) {
    const assignment = current[i]!
    if (assignment.scope === 'TURN' && assignment.speakerTurnId === speakerTurnId) {
      return assignment
    }
  }
  return null
}

/**
 * Best-effort attribution for a turn: prefer a per-turn override, fall back
 * to the tip cluster assignment. Returns `null` when neither exists so the UI
 * can show an honest "unassigned" state.
 */
export function resolveTurnEffectiveAssignment(
  assignments: readonly SpeakerAssignment[],
  turn: { id: string; speakerClusterId: string | null }
): SpeakerAssignment | null {
  const turnScoped = resolveTurnAssignment(assignments, turn.id)
  if (turnScoped) return turnScoped
  if (turn.speakerClusterId) return resolveClusterAssignment(assignments, turn.speakerClusterId)
  return null
}

/**
 * Walk from a leaf assignment id back to the original (root) row it descends
 * from. Undo uses this to find "what was the previous participant?" without
 * needing to load the entire chain into a map — callers pass in the same
 * assignment list already loaded for the panel.
 */
export function resolveAssignmentChain(
  assignments: readonly SpeakerAssignment[],
  leafAssignmentId: string
): SpeakerAssignment[] {
  const byId = new Map<string, SpeakerAssignment>()
  for (const assignment of assignments) byId.set(assignment.id, assignment)
  const chain: SpeakerAssignment[] = []
  let cursor: SpeakerAssignment | undefined = byId.get(leafAssignmentId)
  const seen = new Set<string>()
  while (cursor) {
    if (seen.has(cursor.id)) break // defence in depth against pathological cycles
    seen.add(cursor.id)
    chain.push(cursor)
    if (!cursor.supersedesAssignmentId) break
    cursor = byId.get(cursor.supersedesAssignmentId)
  }
  return chain
}
