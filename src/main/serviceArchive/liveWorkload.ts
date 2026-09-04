/**
 * Live / ASR / presentation workload signals for archive ingest yielding (VRS-269).
 */

export interface ArchiveLiveWorkloadSnapshot {
  serviceRunActive: boolean
  asrBusy: boolean
  presentationBusy: boolean
}

type SnapshotProvider = () => ArchiveLiveWorkloadSnapshot

let provider: SnapshotProvider = () => ({
  serviceRunActive: false,
  asrBusy: false,
  presentationBusy: false
})

export function setArchiveLiveWorkloadProvider(next: SnapshotProvider): void {
  provider = next
}

export function resetArchiveLiveWorkloadProvider(): void {
  provider = () => ({
    serviceRunActive: false,
    asrBusy: false,
    presentationBusy: false
  })
}

export function getArchiveLiveWorkloadSnapshot(): ArchiveLiveWorkloadSnapshot {
  try {
    return provider()
  } catch {
    return {
      serviceRunActive: false,
      asrBusy: false,
      presentationBusy: false
    }
  }
}

export function shouldYieldArchiveIngest(snapshot = getArchiveLiveWorkloadSnapshot()): boolean {
  return snapshot.serviceRunActive || snapshot.asrBusy || snapshot.presentationBusy
}
