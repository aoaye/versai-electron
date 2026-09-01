import type {
  AutosaveSnapshot,
  AutosaveStatus,
  PanelStates,
  ProjectItem,
  ProjectMetadata,
  ProjectSlide
} from '../../../shared/types'
import type { PresentationPreviewSource } from '../../../shared/presentationSource'
import type { DocumentSessionRecoverySnapshot } from '../../../shared/documentSessionRecovery'
import { normalizePresentationPreviewSource } from '../../../shared/presentationSource'
import { normalizeDocumentRecoverySnapshot } from '../../../shared/documentSessionRecovery'
import { normalizePanelStates } from '../../../shared/panelStates'
import {
  normalizeWorkspaceLayoutSnapshot,
  type WorkspaceLayoutSnapshot
} from '../../../shared/workspaceLayoutSnapshot'

export type AutosaveTier = 'immediate' | 'debounced'

export const AUTOSAVE_DEBOUNCE_MS = 800

export interface AutosaveSessionSlice {
  activeId: string
  liveId: string
  activeSlideId: string
  liveSlideId: string
  selectedTab?: string
  panelStates?: PanelStates
  workspaceLayout?: WorkspaceLayoutSnapshot | null
  previewSource?: PresentationPreviewSource | null
  activeDocumentSessionId?: string | null
}

export interface BuildAutosaveSnapshotInput {
  project: ProjectMetadata | null
  items: ProjectItem[]
  slidesByItemId: Record<string, ProjectSlide[]>
  session: AutosaveSessionSlice
  documentRecovery?: DocumentSessionRecoverySnapshot | null
  savedAt?: number
}

export function buildAutosaveSnapshot(input: BuildAutosaveSnapshotInput): AutosaveSnapshot {
  const workspaceLayout = input.session.workspaceLayout
    ? (normalizeWorkspaceLayoutSnapshot(input.session.workspaceLayout) ?? undefined)
    : undefined
  const previewSource = input.session.previewSource
    ? normalizePresentationPreviewSource(input.session.previewSource)
    : undefined
  const documentRecovery = input.documentRecovery
    ? (normalizeDocumentRecoverySnapshot(input.documentRecovery) ?? undefined)
    : undefined
  return {
    version: 1,
    savedAt: input.savedAt ?? Date.now(),
    project: input.project,
    items: input.items,
    slidesByItemId: input.slidesByItemId,
    session: {
      activeId: input.session.activeId,
      liveId: input.session.liveId,
      activeSlideId: input.session.activeSlideId,
      liveSlideId: input.session.liveSlideId,
      selectedTab: input.session.selectedTab,
      panelStates: input.session.panelStates
        ? normalizePanelStates(input.session.panelStates)
        : undefined,
      workspaceLayout,
      previewSource: previewSource ?? undefined,
      activeDocumentSessionId: input.session.activeDocumentSessionId ?? undefined
    },
    ...(documentRecovery ? { documentRecovery } : {})
  }
}

/**
 * Structural flow changes (reorder / add / remove / type / title) → immediate.
 * Notes and other field-only edits → debounced.
 */
export function classifyItemsChange(prev: ProjectItem[], next: ProjectItem[]): AutosaveTier {
  if (prev.length !== next.length) return 'immediate'
  for (let i = 0; i < next.length; i++) {
    const a = prev[i]
    const b = next[i]
    if (!a || a.id !== b.id || a.type !== b.type || a.title !== b.title) {
      return 'immediate'
    }
  }
  return 'debounced'
}

export type AutosaveStatusListener = (status: AutosaveStatus, errorMessage?: string) => void

export interface AutosaveEngineOptions {
  debounceMs?: number
  getSnapshot: () => AutosaveSnapshot
  write: (snapshot: AutosaveSnapshot) => Promise<{ success: boolean; error?: { message: string } }>
  onStatus?: AutosaveStatusListener
  /** Skip writes when false (e.g. no active work session). */
  isEnabled?: () => boolean
}

/**
 * Tiered autosave: immediate flush for structure/selection; debounced for editor churn.
 */
export class AutosaveEngine {
  private debounceMs: number
  private getSnapshot: AutosaveEngineOptions['getSnapshot']
  private write: AutosaveEngineOptions['write']
  private onStatus?: AutosaveStatusListener
  private isEnabled: () => boolean
  private timer: ReturnType<typeof setTimeout> | null = null
  private inFlight: Promise<void> | null = null
  private queuedAfterFlight = false
  private status: AutosaveStatus = 'idle'
  private lastError?: string

  constructor(options: AutosaveEngineOptions) {
    this.debounceMs = options.debounceMs ?? AUTOSAVE_DEBOUNCE_MS
    this.getSnapshot = options.getSnapshot
    this.write = options.write
    this.onStatus = options.onStatus
    this.isEnabled = options.isEnabled ?? (() => true)
  }

  getStatus(): AutosaveStatus {
    return this.status
  }

  getLastError(): string | undefined {
    return this.lastError
  }

  /** Schedule a write. Immediate cancels any pending debounce and flushes now. */
  schedule(tier: AutosaveTier): void {
    if (!this.isEnabled()) return

    if (tier === 'immediate') {
      this.clearTimer()
      void this.flush()
      return
    }

    this.setStatus('idle')
    this.clearTimer()
    this.timer = setTimeout(() => {
      this.timer = null
      void this.flush()
    }, this.debounceMs)
  }

  /** Flush pending debounce and write now (also used on blur / before unload). */
  async flush(): Promise<void> {
    this.clearTimer()
    if (!this.isEnabled()) return

    if (this.inFlight) {
      this.queuedAfterFlight = true
      await this.inFlight
      return
    }

    this.inFlight = this.runWrite()
    try {
      await this.inFlight
    } finally {
      this.inFlight = null
      if (this.queuedAfterFlight) {
        this.queuedAfterFlight = false
        await this.flush()
      }
    }
  }

  dispose(): void {
    this.clearTimer()
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private setStatus(status: AutosaveStatus, errorMessage?: string): void {
    this.status = status
    if (status === 'error') {
      this.lastError = errorMessage
    } else if (status === 'saved') {
      this.lastError = undefined
    }
    this.onStatus?.(status, errorMessage)
  }

  private async runWrite(): Promise<void> {
    this.setStatus('saving')
    try {
      const snapshot = this.getSnapshot()
      const res = await this.write(snapshot)
      if (!res.success) {
        this.setStatus('error', res.error?.message || 'Autosave failed')
        return
      }
      this.setStatus('saved')
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.setStatus('error', message)
    }
  }
}
