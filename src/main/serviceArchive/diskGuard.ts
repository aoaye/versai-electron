/**
 * Low-disk fail-closed guard for archive ingest (VRS-269).
 * Injectable for tests; default measures free space on the Electron userData volume
 * (where `database.db` lives), not a generic home `.config` path.
 */

import { statfs } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Fail closed when free bytes drop below this floor (256 MiB). */
export const ARCHIVE_MIN_FREE_BYTES = 256 * 1024 * 1024

export class ArchiveLowDiskError extends Error {
  readonly code = 'ARCHIVE_LOW_DISK' as const
  constructor(readonly freeBytes: number) {
    super(`Insufficient disk space for archive ingest (${freeBytes} bytes free)`)
    this.name = 'ArchiveLowDiskError'
  }
}

type FreeBytesProvider = () => Promise<number>

let freeBytesProvider: FreeBytesProvider | null = null
/** Directory on the volume that holds the app database (set from main via installRuntime). */
let userDataPath: string | null = null

export function setArchiveFreeBytesProvider(provider: FreeBytesProvider | null): void {
  freeBytesProvider = provider
}

export function setArchiveUserDataPath(path: string | null): void {
  userDataPath = path
}

export function resetArchiveDiskGuardForTests(): void {
  freeBytesProvider = null
  userDataPath = null
}

async function defaultFreeBytes(): Promise<number> {
  // Prefer Electron userData (database.db volume). Fall back to ~/.config/versai only
  // when installRuntime has not run (e.g. isolated unit tests without Electron app).
  const target = userDataPath ?? join(homedir(), '.config', 'versai')
  try {
    const stats = await statfs(target)
    return Number(stats.bfree) * Number(stats.bsize)
  } catch {
    // If we cannot measure, fail closed with 0 so ingest does not write partial gens.
    return 0
  }
}

export async function getArchiveFreeBytes(): Promise<number> {
  if (freeBytesProvider) return freeBytesProvider()
  return defaultFreeBytes()
}

export async function assertArchiveDiskSpace(
  minFreeBytes: number = ARCHIVE_MIN_FREE_BYTES
): Promise<number> {
  const free = await getArchiveFreeBytes()
  if (free < minFreeBytes) {
    throw new ArchiveLowDiskError(free)
  }
  return free
}
