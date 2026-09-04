/**
 * Thin IPC-facing facade so the handler file stays free of deep host wiring.
 */

import {
  cancelArchiveIngest,
  enqueueArchiveIngest,
  getArchiveIngestStatus,
  reconcileArchiveIngest
} from '../serviceArchive/archiveIngestHost'
import { listArchiveIngestJobs } from '../../db/repositories/serviceArchiveRepository'
import type {
  ArchiveIngestJobRecord,
  ArchiveSourceKey
} from '../../shared/serviceArchive/ingestTypes'

export function listArchiveIngestJobsStatus(serviceRunId?: string): ArchiveIngestJobRecord[] {
  return listArchiveIngestJobs(serviceRunId ? { serviceRunId } : undefined)
}

export { cancelArchiveIngest, enqueueArchiveIngest, getArchiveIngestStatus, reconcileArchiveIngest }

export type { ArchiveSourceKey }
