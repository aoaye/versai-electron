/**
 * @jest-environment jsdom
 */
import {
  WORKSPACE_PANEL_IDS,
  getWorkspacePanelDefinition,
  isWorkspacePanelId
} from '../../../../src/shared/workspacePanels'
import { useServiceReviewStore } from '../../../../src/renderer/src/stores/serviceReviewStore'
import { previewDownstreamStale } from '../../../../src/shared/serviceUnderstanding/review/previewDownstreamStale'

describe('Service Review panel registration smoke (VRS-226)', () => {
  beforeEach(() => {
    useServiceReviewStore.setState({
      selectedRunId: null,
      lastReviewableRun: null,
      selection: null,
      stalePreview: null,
      pendingRerunScope: null,
      loading: false,
      busy: false
    })
  })

  it('registers service-review as a dockable singleton panel', () => {
    expect(isWorkspacePanelId('service-review')).toBe(true)
    expect(WORKSPACE_PANEL_IDS).toContain('service-review')
    const def = getWorkspacePanelDefinition('service-review')
    expect(def.title).toBe('Service Review')
    expect(def.singleton).toBe(true)
    expect(def.closePolicy).toBe('hide')
    expect(def.floatable).toBe(true)
    expect(def.maximizable).toBe(true)
    expect(def.popOutEligible).toBe(true)
    expect(def.componentKey).toBe('workspace.service-review')
  })

  it('store selection sync and stale preview stay local to Review', () => {
    useServiceReviewStore.getState().selectClaim({
      source: 'fact',
      id: 'f1',
      label: 'Claim',
      evidenceIds: ['e1'],
      provenance: { domain: 'facts' }
    })
    expect(useServiceReviewStore.getState().selection?.id).toBe('f1')

    const preview = useServiceReviewStore.getState().previewRerun('facts')
    expect(preview).toEqual(previewDownstreamStale('facts'))
    expect(useServiceReviewStore.getState().stalePreview?.scope).toBe('facts')

    useServiceReviewStore.getState().clearSelection()
    useServiceReviewStore.getState().clearStalePreview()
    expect(useServiceReviewStore.getState().selection).toBeNull()
    expect(useServiceReviewStore.getState().stalePreview).toBeNull()
  })

  it('remembers ended runs for Review entry without starting analysis', () => {
    useServiceReviewStore.getState().rememberReviewableRun({
      id: 'run-1',
      planId: null,
      title: 'Sunday',
      startedAt: new Date(),
      endedAt: new Date(),
      startSource: 'EXPLICIT',
      status: 'ENDED',
      capabilitySnapshot: null,
      createdAt: new Date()
    })
    expect(useServiceReviewStore.getState().lastReviewableRun?.id).toBe('run-1')
    expect(useServiceReviewStore.getState().selectedRunId).toBe('run-1')
  })

  it('clearReviewableRun drops stale Review entry after discard', () => {
    useServiceReviewStore.getState().rememberReviewableRun({
      id: 'run-discard',
      planId: null,
      title: 'Interrupted',
      startedAt: new Date(),
      endedAt: null,
      startSource: 'EXPLICIT',
      status: 'INTERRUPTED',
      capabilitySnapshot: null,
      createdAt: new Date()
    })
    useServiceReviewStore.getState().clearReviewableRun('run-discard')
    expect(useServiceReviewStore.getState().lastReviewableRun).toBeNull()
    expect(useServiceReviewStore.getState().selectedRunId).toBeNull()
  })

  it('cancelBusy does not clear busy while rerun is still marked busy', async () => {
    useServiceReviewStore.setState({ selectedRunId: 'run-1', busy: true, cancelling: false })
    const api = {
      cancel: jest.fn(async () => ({ success: true, data: { cancelled: true } }))
    }
    ;(window as unknown as { api: Record<string, unknown> }).api = {
      serviceTopicDetection: api,
      serviceFacts: api,
      serviceNotes: api
    }
    await useServiceReviewStore.getState().cancelBusy()
    expect(useServiceReviewStore.getState().busy).toBe(true)
    expect(useServiceReviewStore.getState().cancelling).toBe(true)
    expect(api.cancel).toHaveBeenCalledTimes(3)
  })

  it('loadRun discards stale responses if selectedRunId changes mid-flight', async () => {
    let resolveFirst: ((v: unknown) => void) | null = null
    const timelineGetCurrent = jest.fn(
      (runId: string) =>
        new Promise((resolve) => {
          if (runId === 'run-a') {
            resolveFirst = resolve
          } else {
            resolve({ success: true, data: null })
          }
        })
    )
    const emptyList = jest.fn(async () => ({ success: true, data: [] }))
    const nullGet = jest.fn(async () => ({ success: true, data: null }))
    ;(window as unknown as { api: Record<string, unknown> }).api = {
      serviceTimeline: {
        getCurrent: timelineGetCurrent,
        listConflicts: emptyList,
        listOverrides: emptyList
      },
      servicePlanActual: {
        getCurrent: nullGet,
        listPairs: emptyList,
        listConflicts: emptyList,
        listOverrides: emptyList
      },
      serviceFacts: { list: emptyList, listConflicts: emptyList, listOverrides: emptyList },
      serviceTopicDetection: {
        getCurrent: nullGet,
        listOccurrences: emptyList,
        listConflicts: emptyList,
        listOverrides: emptyList
      },
      serviceNotes: { getCurrent: nullGet, listSections: emptyList, listOverrides: emptyList },
      serviceEvents: { list: emptyList },
      speakerIdentity: {
        loadReviewBundle: nullGet,
        getPlaybackUri: async () => ({ success: true, data: { uri: null } })
      }
    }

    useServiceReviewStore.setState({ selectedRunId: 'run-a', timeline: null })
    const firstLoad = useServiceReviewStore.getState().loadRun('run-a')
    // User switches to run-b before run-a resolves
    useServiceReviewStore.setState({ selectedRunId: 'run-b' })
    resolveFirst!({
      success: true,
      data: { id: 'tl-stale', serviceRunId: 'run-a', version: 1, status: 'CURRENT', segments: [] }
    })
    await firstLoad
    expect(useServiceReviewStore.getState().timeline).toBeNull()
  })
})
