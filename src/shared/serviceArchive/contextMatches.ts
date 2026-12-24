/** Evidence is in original service time. A series tag has no playback position. */
export interface ArchiveContextMatch {
  serviceRunId: string
  kind: 'series' | 'speaker' | 'scripture' | 'theme' | 'song'
  label: string
  startServiceUs: number | null
  laterServiceUs?: number[]
}

export interface ArchiveContextFilters {
  series?: string
  serviceType?: string
  dateFrom?: string
}
