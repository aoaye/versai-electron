import type { ProjectItem } from '../../../shared/types'
import type { StartServiceRunPlanSnapshotItem } from '../../../shared/serviceEvents'

/**
 * Map active project agenda items into an immutable start-run plan snapshot (VRS-222).
 * Songs prefer librarySongId as the stable linked resource id when present.
 */
export function projectItemsToPlanSnapshot(
  items: readonly ProjectItem[],
  planId?: string | null
): {
  planId: string | null
  items: StartServiceRunPlanSnapshotItem[]
} {
  return {
    planId: planId ?? null,
    items: items.map((item, index) => {
      const linkedResourceId = item.type === 'song' ? (item.librarySongId ?? item.id) : item.id
      return {
        id: item.id,
        position: index,
        type: item.type,
        title: item.title,
        linkedResourceId,
        linkedResourceKind: item.type,
        plannedDurationServiceUs: null
      }
    })
  }
}
