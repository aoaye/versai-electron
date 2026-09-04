/**
 * Low-disk fail-closed guard for archive ingest (VRS-269).
 * Injectable for tests; default uses free space under the userData-ish path.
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

export function setArchiveFreeBytesProvider(provider: FreeBytesProvider | null): void {
  freeBytesProvider = provider
}

async function defaultFreeBytes(): Promise<number> {
  const target = join(homedir(), '.config')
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
