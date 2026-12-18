/**
 * Workspace panel registry (VRS-191 / VRS-192).
 * Singleton tool panels — docking / float / maximize are policy-gated.
 */

export const WORKSPACE_PANEL_IDS = [
  'service-flow',
  'library-browser',
  'live-transcript',
  'scripture-suggestions',
  'editor-viewer',
  'output-preview',
  'media-browser',
  'service-review',
  'archive',
  'diagnostics'
] as const

export type WorkspacePanelId = (typeof WORKSPACE_PANEL_IDS)[number]

/** Panels that must appear in a complete default Dockview layout. */
export const LAYOUT_REQUIRED_PANEL_IDS = [
  'service-flow',
  'library-browser',
  'live-transcript',
  'editor-viewer',
  'output-preview',
  'media-browser'
] as const satisfies readonly WorkspacePanelId[]

export type WorkspacePanelDefaultRegion = 'left' | 'center' | 'right' | 'bottom'

export type WorkspacePanelClosePolicy = 'hide' | 'required'

export type WorkspacePanelErrorArea =
  | 'service'
  | 'database'
  | 'scripture'
  | 'transcription'
  | 'displays'
  | 'editors'
  | 'media'

export interface WorkspacePanelDefinition {
  id: WorkspacePanelId
  title: string
  /** Stable key for Dockview component registration. */
  componentKey: string
  minWidthPx: number
  minHeightPx: number
  singleton: true
  closePolicy: WorkspacePanelClosePolicy
  /** In-window float allowed (bounded to Dockview viewport). */
  floatable: boolean
  /** Group maximize / restore allowed. */
  maximizable: boolean
  /** OS pop-out window eligibility (VRS-195). */
  popOutEligible: boolean
  defaultRegion: WorkspacePanelDefaultRegion
  /** Default collapsed on first run (Live transcript). */
  defaultCollapsed: boolean
  errorArea: WorkspacePanelErrorArea
}

export const WORKSPACE_PANEL_DEFINITIONS: readonly WorkspacePanelDefinition[] = [
  {
    id: 'service-flow',
    title: 'Agenda',
    componentKey: 'workspace.service-flow',
    minWidthPx: 220,
    minHeightPx: 160,
    singleton: true,
    closePolicy: 'hide',
    floatable: true,
    maximizable: true,
    popOutEligible: true,
    defaultRegion: 'left',
    defaultCollapsed: false,
    errorArea: 'service'
  },
  {
    id: 'library-browser',
    title: 'Library',
    componentKey: 'workspace.library-browser',
    minWidthPx: 220,
    minHeightPx: 160,
    singleton: true,
    closePolicy: 'hide',
    floatable: true,
    maximizable: true,
    popOutEligible: true,
    defaultRegion: 'left',
    defaultCollapsed: false,
    errorArea: 'database'
  },
  {
    id: 'live-transcript',
    title: 'Live transcript',
    componentKey: 'workspace.live-transcript',
    minWidthPx: 220,
    minHeightPx: 120,
    singleton: true,
    closePolicy: 'hide',
    floatable: true,
    maximizable: true,
    popOutEligible: false,
    defaultRegion: 'left',
    defaultCollapsed: true,
    errorArea: 'transcription'
  },
  {
    id: 'scripture-suggestions',
    title: 'Scripture suggestions',
    componentKey: 'workspace.scripture-suggestions',
    minWidthPx: 240,
    minHeightPx: 160,
    singleton: true,
    closePolicy: 'hide',
    floatable: true,
    maximizable: true,
    popOutEligible: false,
    defaultRegion: 'bottom',
    defaultCollapsed: false,
    errorArea: 'transcription'
  },
  {
    id: 'editor-viewer',
    title: 'Editor / Viewer',
    componentKey: 'workspace.editor-viewer',
    minWidthPx: 320,
    minHeightPx: 260,
    singleton: true,
    closePolicy: 'required',
    floatable: true,
    maximizable: true,
    popOutEligible: true,
    defaultRegion: 'center',
    defaultCollapsed: false,
    errorArea: 'editors'
  },
  {
    id: 'output-preview',
    title: 'Output Preview',
    componentKey: 'workspace.output-preview',
    minWidthPx: 240,
    minHeightPx: 160,
    singleton: true,
    closePolicy: 'hide',
    floatable: true,
    maximizable: true,
    popOutEligible: true,
    defaultRegion: 'right',
    defaultCollapsed: false,
    errorArea: 'displays'
  },
  {
    id: 'media-browser',
    title: 'Media Browser',
    componentKey: 'workspace.media-browser',
    minWidthPx: 280,
    minHeightPx: 140,
    singleton: true,
    closePolicy: 'hide',
    floatable: true,
    maximizable: true,
    popOutEligible: true,
    defaultRegion: 'bottom',
    defaultCollapsed: false,
    errorArea: 'media'
  },
  {
    id: 'service-review',
    title: 'Service Review',
    componentKey: 'workspace.service-review',
    minWidthPx: 360,
    minHeightPx: 220,
    singleton: true,
    closePolicy: 'hide',
    floatable: true,
    maximizable: true,
    popOutEligible: true,
    defaultRegion: 'center',
    defaultCollapsed: false,
    errorArea: 'service'
  },
  {
    id: 'archive',
    title: 'Archive',
    componentKey: 'workspace.archive',
    minWidthPx: 360,
    minHeightPx: 220,
    singleton: true,
    closePolicy: 'hide',
    floatable: true,
    maximizable: true,
    popOutEligible: true,
    defaultRegion: 'center',
    defaultCollapsed: false,
    errorArea: 'service'
  },
  {
    id: 'diagnostics',
    title: 'Diagnostics',
    componentKey: 'workspace.diagnostics',
    minWidthPx: 280,
    minHeightPx: 180,
    singleton: true,
    closePolicy: 'hide',
    floatable: true,
    maximizable: true,
    popOutEligible: true,
    defaultRegion: 'center',
    defaultCollapsed: false,
    errorArea: 'transcription'
  }
] as const

const BY_ID = new Map(WORKSPACE_PANEL_DEFINITIONS.map((d) => [d.id, d]))

export function isWorkspacePanelId(value: unknown): value is WorkspacePanelId {
  return typeof value === 'string' && (WORKSPACE_PANEL_IDS as readonly string[]).includes(value)
}

export function getWorkspacePanelDefinition(id: WorkspacePanelId): WorkspacePanelDefinition {
  const def = BY_ID.get(id)
  if (!def) throw new Error(`Unknown workspace panel id: ${id}`)
  return def
}

/** Ensure each layout-required singleton id appears exactly once in a placement list. */
export function ensureSingletonPanelIds(ids: readonly string[]): WorkspacePanelId[] {
  const seen = new Set<string>()
  const out: WorkspacePanelId[] = []
  for (const raw of ids) {
    if (!isWorkspacePanelId(raw)) {
      throw new Error(`Invalid workspace panel id: ${raw}`)
    }
    if (seen.has(raw)) {
      throw new Error(`Duplicate workspace panel id: ${raw}`)
    }
    seen.add(raw)
    out.push(raw)
  }
  for (const required of LAYOUT_REQUIRED_PANEL_IDS) {
    if (!seen.has(required)) {
      throw new Error(`Missing required workspace panel: ${required}`)
    }
  }
  return out
}

/** Default left-to-right / top-to-bottom placement for first-run layout construction. */
export function defaultWorkspacePanelPlacement(): {
  left: WorkspacePanelId[]
  center: WorkspacePanelId[]
  right: WorkspacePanelId[]
  bottom: WorkspacePanelId[]
} {
  return {
    left: ['service-flow', 'library-browser', 'live-transcript'],
    center: ['editor-viewer'],
    right: ['output-preview'],
    bottom: ['media-browser']
  }
}
