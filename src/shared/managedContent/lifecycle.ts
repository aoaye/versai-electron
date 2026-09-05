/**
 * Pure lifecycle guards for revocation, withdrawal, supersession, pinning, and last-usable (VRS-238).
 */

import type {
  InstalledPackageState,
  PinRecord,
  RevocationRecord,
  SupersessionRecord,
  WithdrawalRecord
} from './types'

export type LifecycleGuardFailReason =
  | 'last_usable_protected'
  | 'pinned_blocks_supersession'
  | 'not_installed'
  | 'not_found'

export interface LifecycleGuardOk {
  ok: true
}

export interface LifecycleGuardFail {
  ok: false
  reason: LifecycleGuardFailReason
  detail: string
}

export type LifecycleGuardResult = LifecycleGuardOk | LifecycleGuardFail

function findInstall(
  installs: readonly InstalledPackageState[],
  packageId: string,
  releaseId?: string
): InstalledPackageState | undefined {
  return installs.find(
    (i) =>
      i.packageId === packageId &&
      (releaseId === undefined || i.releaseId === releaseId) &&
      i.installed
  )
}

function usableInstallsForPackage(
  installs: readonly InstalledPackageState[],
  packageId: string
): InstalledPackageState[] {
  return installs.filter(
    (i) =>
      i.packageId === packageId &&
      i.installed &&
      (i.health === 'healthy' || i.health === 'degraded' || i.lastUsable)
  )
}

/**
 * Refuse revoke / withdraw / delete when the target is the last usable package install.
 */
export function assertCanRemoveOrRevoke(input: {
  installs: readonly InstalledPackageState[]
  packageId: string
  releaseId: string
  action: 'revoke' | 'withdraw' | 'delete'
}): LifecycleGuardResult {
  const target = findInstall(input.installs, input.packageId, input.releaseId)
  if (!target) {
    // Remote revoke of never-installed release is allowed at the record level.
    if (input.action === 'revoke' || input.action === 'withdraw') {
      return { ok: true }
    }
    return {
      ok: false,
      reason: 'not_found',
      detail: `No installed release ${input.releaseId} for package ${input.packageId}`
    }
  }

  const usable = usableInstallsForPackage(input.installs, input.packageId)
  const isLastUsable =
    target.lastUsable || (usable.length === 1 && usable[0]?.releaseId === input.releaseId)

  if (isLastUsable) {
    return {
      ok: false,
      reason: 'last_usable_protected',
      detail: `Cannot ${input.action} the last usable package ${input.packageId}@${input.releaseId}`
    }
  }

  return { ok: true }
}

/**
 * Automatic supersession is blocked while a pin is active for the package.
 * Manual supersession (automatic: false) may proceed after explicit operator intent.
 */
export function assertCanSupersede(input: {
  pin: PinRecord | null | undefined
  supersession: Pick<SupersessionRecord, 'packageId' | 'previousReleaseId' | 'automatic'>
}): LifecycleGuardResult {
  const pin = input.pin
  if (
    pin &&
    pin.packageId === input.supersession.packageId &&
    pin.releaseId === input.supersession.previousReleaseId &&
    input.supersession.automatic !== false
  ) {
    return {
      ok: false,
      reason: 'pinned_blocks_supersession',
      detail: `Pin on ${pin.packageId}@${pin.releaseId} blocks automatic supersession until unpinned`
    }
  }
  return { ok: true }
}

/** Whether a release remains rollback-eligible given install state and revocation/withdrawal. */
export function isRollbackEligible(input: {
  install: InstalledPackageState
  revocations?: readonly RevocationRecord[]
  withdrawals?: readonly WithdrawalRecord[]
}): boolean {
  if (!input.install.rollbackEligible) return false
  if (!input.install.installed) return false
  if (input.install.health === 'corrupt' || input.install.health === 'missing_artifact') {
    return false
  }
  const revoked = (input.revocations ?? []).some((r) => r.releaseId === input.install.releaseId)
  if (revoked) return false
  const withdrawn = (input.withdrawals ?? []).some((w) => w.releaseId === input.install.releaseId)
  if (withdrawn) return false
  return true
}

/** Apply pin: blocks automatic supersession until removed. */
export function applyPin(pins: readonly PinRecord[], pin: PinRecord): PinRecord[] {
  return [...pins.filter((p) => p.packageId !== pin.packageId), pin]
}

export function removePin(pins: readonly PinRecord[], packageId: string): PinRecord[] {
  return pins.filter((p) => p.packageId !== packageId)
}
