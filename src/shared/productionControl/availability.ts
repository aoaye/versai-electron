import { isCoreFreeCapabilityKey } from '../capabilities/coreBaseline'
import type {
  ProductionAvailabilityEntry,
  ProductionAvailabilitySnapshot,
  ProductionControlRegistry,
  ProductionStateSnapshot
} from './types'

/**
 * Availability for automation transports.
 * Manual Core Free commands remain authoritative even when automationAvailable is false.
 */
export function buildProductionAvailabilitySnapshot(
  registry: ProductionControlRegistry,
  snapshot: ProductionStateSnapshot
): ProductionAvailabilitySnapshot {
  const entries: ProductionAvailabilityEntry[] = registry.commands.map((command) => {
    const manualAlwaysAvailable = isCoreFreeCapabilityKey(command.capabilityKey)
    const capabilityOk = snapshot.capabilityAllowed[command.capabilityKey] === true
    let available = capabilityOk
    let reason: string | null = null

    if (!capabilityOk) {
      available = false
      reason =
        snapshot.capabilityAllowed[command.capabilityKey] === false
          ? `capability ${command.capabilityKey} denied`
          : `capability ${command.capabilityKey} unknown`
    } else if (!snapshot.automationAvailable && !manualAlwaysAvailable) {
      available = false
      reason = 'automation degraded'
    }

    return {
      commandId: command.id,
      available,
      reason,
      manualAlwaysAvailable
    }
  })

  return {
    atMs: snapshot.atMs,
    automationAvailable: snapshot.automationAvailable,
    entries
  }
}

/**
 * Manual Core Free commands stay usable when automation is degraded.
 * Returns false if any Core Free entry is missing or marked unavailable for reasons
 * other than an explicit capability denial (those are entitlement, not automation).
 */
export function manualCommandsRemainAuthoritative(
  snapshot: ProductionAvailabilitySnapshot
): boolean {
  const manualEntries = snapshot.entries.filter((entry) => entry.manualAlwaysAvailable)
  if (manualEntries.length === 0) return false
  if (!snapshot.automationAvailable) {
    return manualEntries.every(
      (entry) => entry.available || entry.reason?.startsWith('capability ') === true
    )
  }
  return manualEntries.every((entry) => entry.manualAlwaysAvailable)
}

export function coreFreeEntriesWhenAutomationDegraded(
  snapshot: ProductionAvailabilitySnapshot
): readonly ProductionAvailabilityEntry[] {
  return snapshot.entries.filter(
    (entry) =>
      entry.manualAlwaysAvailable &&
      (entry.available || entry.reason?.startsWith('capability ') === true)
  )
}
