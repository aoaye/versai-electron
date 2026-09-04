/**
 * Thin IPC-facing facade so the handler file stays free of deep host wiring.
 */

import {
  cancelArchiveIngest,
  enqueueArchiveIngest,
  getArchiveIngestStatus,
  reconcileArchiveIngest
} from '../serviceArchive/archiveIngestHost'
import {
  beginArchiveSearchRequest,
  cancelArchiveSearchRequest,
  endArchiveSearchRequest,
  searchArchive,
  ArchiveSearchAbortError
} from '../serviceArchive/archiveSearchService'
import { listArchiveIngestJobs } from '../../db/repositories/serviceArchiveRepository'
import type {
  ArchiveIngestJobRecord,
  ArchiveSourceKey
} from '../../shared/serviceArchive/ingestTypes'
import type {
  ArchiveSearchQuery,
  ArchiveSearchResult
} from '../../shared/serviceArchive/archiveSearch'

export function listArchiveIngestJobsStatus(serviceRunId?: string): ArchiveIngestJobRecord[] {
  return listArchiveIngestJobs(serviceRunId ? { serviceRunId } : undefined)
}

export interface ArchiveSearchIpcInput extends ArchiveSearchQuery {
  /**
   * Optional caller-supplied request id so subsequent `serviceArchive:cancelSearch`
   * can target this exact call. Ignored when omitted.
   */
  requestId?: string
}

export async function performArchiveSearch(
  input: ArchiveSearchIpcInput
): Promise<ArchiveSearchResult> {
  const requestId = input.requestId
  if (!requestId) {
    return searchArchive(input)
  }
  const controller = beginArchiveSearchRequest(requestId)
  try {
    return await searchArchive(input, { signal: controller.signal })
  } catch (err) {
    if (err instanceof ArchiveSearchAbortError) {
      throw err
    }
    throw err
  } finally {
    endArchiveSearchRequest(requestId, controller)
  }
}

export {
  cancelArchiveIngest,
  cancelArchiveSearchRequest,
  enqueueArchiveIngest,
  getArchiveIngestStatus,
  reconcileArchiveIngest
}

export type { ArchiveSourceKey }
