import type {
  AutosaveSnapshot,
  PanelStates,
  ProjectItem,
  ProjectMetadata,
  ProjectSlide
} from '../../../shared/types'
import { migrateScriptureProjectItems } from '../../../shared/scriptureReference'
import { normalizePanelStates } from '../../../shared/panelStates'
import {
  normalizeWorkspaceLayoutSnapshot,
  type WorkspaceLayoutSnapshot
} from '../../../shared/workspaceLayoutSnapshot'
import { normalizePresentationPreviewSource } from '../../../shared/presentationSource'
import type { PresentationPreviewSource } from '../../../shared/presentationSource'
import type { DocumentSessionRecoverySnapshot } from '../../../shared/documentSessionRecovery'
import { normalizeDocumentRecoverySnapshot } from '../../../shared/documentSessionRecovery'
import type { DocumentSessionId } from '../../../shared/documentSession'

/** Pure mapping from autosave snapshot → values applied during crash restore. */
export interface SessionRestorePlan {
  project: ProjectMetadata | null
  items: ProjectItem[]
  slidesByItemId: Record<string, ProjectSlide[]>
  activeId: string
  previewSlides: ProjectSlide[]
  activeSlideId: string
  selectedTab?: string
  panelStates?: PanelStates
  workspaceLayout?: WorkspaceLayoutSnapshot
  previewSource?: PresentationPreviewSource | null
  activeDocumentSessionId?: DocumentSessionId | null
  documentRecovery?: DocumentSessionRecoverySnapshot
  hasUnsavedChanges: true
}

function resolveSlideId(slides: ProjectSlide[], preferredId: string): string {
  if (!slides.length) return ''
  if (preferredId && slides.some((s) => s.id === preferredId)) return preferredId
  return slides[0].id
}

/**
 * Build a restore plan from an autosave snapshot (no store side effects).
 * Restore the preview only. Public outputs require a new operator cue.
 */
export function buildSessionRestorePlan(snapshot: AutosaveSnapshot): SessionRestorePlan {
  const slidesByItemId = { ...snapshot.slidesByItemId }
  const items = [...snapshot.items]
  const activeId = items.some((item) => item.id === snapshot.session.activeId)
    ? snapshot.session.activeId
    : items[0]?.id || ''

  const previewSlides =
    activeId && Object.hasOwn(slidesByItemId, activeId) && Array.isArray(slidesByItemId[activeId])
      ? [...slidesByItemId[activeId]]
      : []

  const activeSlideId = resolveSlideId(previewSlides, snapshot.session.activeSlideId)

  const panelStates = snapshot.session.panelStates
    ? normalizePanelStates(snapshot.session.panelStates)
    : undefined
  // Prefer an explicit session snapshot. Do not synthesize workspaceLayout from
  // panelStates alone — that would clobber a good settings layout with default
  // left-stack order during crash restore of pre-VRS-193 autosaves.
  const workspaceLayout =
    normalizeWorkspaceLayoutSnapshot(snapshot.session.workspaceLayout) ?? undefined
  const previewSource = snapshot.session.previewSource
    ? normalizePresentationPreviewSource(snapshot.session.previewSource)
    : null
  const documentRecovery = snapshot.documentRecovery
    ? (normalizeDocumentRecoverySnapshot(snapshot.documentRecovery) ?? undefined)
    : undefined

  return {
    project: snapshot.project,
    items,
    slidesByItemId,
    activeId,
    previewSlides,
    activeSlideId,
    selectedTab: snapshot.session.selectedTab,
    panelStates,
    workspaceLayout,
    previewSource,
    activeDocumentSessionId:
      typeof snapshot.session.activeDocumentSessionId === 'string' &&
      !Object.hasOwn(Object.prototype, snapshot.session.activeDocumentSessionId)
        ? snapshot.session.activeDocumentSessionId
        : null,
    documentRecovery,
    hasUnsavedChanges: true
  }
}

export function formatAutosaveSavedAt(savedAt?: number): string {
  if (!savedAt) return 'Unknown time'
  try {
    return new Date(savedAt).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    })
  } catch {
    return 'Unknown time'
  }
}

export interface ApplySessionRestoreDeps {
  setActiveProject: (project: ProjectMetadata | null) => void
  addRecentProject: (project: ProjectMetadata) => void | Promise<void>
  clearHistory: () => void
  replaceAllSlides: (record: Record<string, ProjectSlide[]>) => void
  setItems: (items: ProjectItem[], skipHistory?: boolean) => void
  setActiveId: (id: string) => void
  clearTransientPreviewSlides: () => void
  setActiveSlideId: (id: string) => void
  setPreviewSource: (source: PresentationPreviewSource | null) => void
  updateSettings: (partial: {
    selectedTab?: string
    panelStates?: PanelStates
    workspaceLayout?: WorkspaceLayoutSnapshot
  }) => void | Promise<void>
  onFailedDrafts?: (titles: string[]) => void
  setHasUnsavedChanges: (dirty: boolean) => void
}

/** Apply restore plan into app stores / local state. */
export async function applySessionRestore(
  snapshot: AutosaveSnapshot,
  deps: ApplySessionRestoreDeps
): Promise<SessionRestorePlan> {
  const plan = buildSessionRestorePlan(snapshot)

  deps.clearHistory()
  deps.replaceAllSlides(plan.slidesByItemId)
  deps.setItems(migrateScriptureProjectItems(plan.items), true)
  deps.setActiveId(plan.activeId)
  deps.clearTransientPreviewSlides()
  deps.setActiveSlideId(plan.activeSlideId)
  deps.setPreviewSource(plan.previewSource ?? null)

  deps.setActiveProject(plan.project)
  if (plan.project?.path) {
    await deps.addRecentProject(plan.project)
  }

  const settingsPatch: {
    selectedTab?: string
    panelStates?: PanelStates
    workspaceLayout?: WorkspaceLayoutSnapshot
  } = {}
  if (plan.selectedTab) settingsPatch.selectedTab = plan.selectedTab
  if (plan.panelStates) settingsPatch.panelStates = plan.panelStates
  if (plan.workspaceLayout) settingsPatch.workspaceLayout = plan.workspaceLayout
  if (Object.keys(settingsPatch).length > 0) {
    await deps.updateSettings(settingsPatch)
  }

  deps.setHasUnsavedChanges(true)

  if (plan.workspaceLayout || plan.documentRecovery) {
    const { reconcileDocumentWorkspace } = await import('../workspace/reconcileDocumentWorkspace')
    const { failedDrafts } = await reconcileDocumentWorkspace({
      layoutSnapshot: plan.workspaceLayout,
      recoverySnapshot: plan.documentRecovery,
      activeDocumentSessionId: plan.activeDocumentSessionId
    })
    if (failedDrafts.length) deps.onFailedDrafts?.(failedDrafts)
  }

  if (plan.previewSource && plan.previewSlides.length === 0) {
    const { refreshPreviewFromSource } = await import('../documents/documentPresentationBridge')
    await refreshPreviewFromSource()
    deps.setActiveSlideId(plan.activeSlideId)
  }

  return plan
}
