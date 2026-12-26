import {
  handleGlobalKeyDown,
  type GlobalKeyboardShortcutDeps
} from '../../../src/renderer/src/hooks/useGlobalKeyboardShortcuts'
import { useElementWidth } from '../../../src/renderer/src/hooks/useElementWidth'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '../../../src/renderer/src/components/ui'
import { ServiceAudioPlayer } from '../../../src/renderer/src/components/archive/ServiceAudioPlayer'
import { ArchiveWorkspace } from '../../../src/renderer/src/components/archive/ArchiveWorkspace'
import { useArchiveStore } from '../../../src/renderer/src/stores/archiveStore'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import type { ArchivedServiceSummary } from '../../../src/shared/serviceArchive'

jest.mock('../../../src/renderer/src/hooks/useElementWidth', () => ({
  useElementWidth: jest.fn(() => 1200)
}))

const SAMPLE_SERVICE: ArchivedServiceSummary = {
  serviceRunId: 'run-1',
  lifecycleState: 'FINALIZED',
  deletionGeneration: 0,
  archivedAt: '2026-12-21T16:40:00.000Z',
  finalizedAt: '2026-12-21T16:40:00.000Z',
  reopenedAt: null,
  retentionMode: 'SAVE_LOCAL',
  allowsDurableArchive: true,
  tombstonedAt: null,
  mayIndex: true,
  mayExport: true,
  title: 'Sunday Service',
  startedAt: '2026-12-21T15:32:00.000Z',
  endedAt: '2026-12-21T16:37:00.000Z',
  runStatus: 'ENDED',
  series: 'Foundations',
  serviceType: 'Sunday Service'
}

describe('ArchiveWorkspace unified 3-zone workspace (VRS-423)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(useElementWidth).mockReturnValue(1200)
    useArchiveStore.setState({
      services: [SAMPLE_SERVICE],
      servicesLoading: false,
      servicesError: null,
      selectedServiceRunId: 'run-1',
      searchHits: [],
      pendingConfirmation: null,
      actionNotice: null,
      refreshBrowse: jest.fn().mockResolvedValue(undefined),
      selectService: jest.fn().mockResolvedValue(undefined),
      runSearch: jest.fn().mockResolvedValue(undefined),
      clearSearch: jest.fn()
    })
    useSettingsStore.setState({
      speakerDetectionEnabled: false,
      reviewMarkers: {},
      reviewMarkerNotes: {},
      customHotwords: ''
    })
    const w = window as unknown as { api?: Record<string, unknown> }
    w.api = {
      structuredGeneration: {
        listModels: jest.fn().mockResolvedValue({ success: true, data: { activeModelId: null } })
      },
      serviceEvents: {
        list: jest.fn().mockResolvedValue({ success: true, data: [] })
      },
      serviceNotes: {
        getCurrent: jest.fn().mockResolvedValue({ success: true, data: null }),
        getAccepted: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      serviceTranscript: {
        getSessionForRun: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      serviceTimeline: { getCurrent: jest.fn().mockResolvedValue({ success: true, data: null }) },
      servicePlanAlignment: {
        getCurrent: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      serviceTopicDetection: {
        getCurrent: jest.fn().mockResolvedValue({ success: true, data: null })
      },
      serviceFacts: { getCurrent: jest.fn().mockResolvedValue({ success: true, data: null }) },
      speakerIdentity: {
        getReviewBundle: jest.fn().mockResolvedValue({ success: true, data: null })
      }
    }
  })

  function renderRecording(): {
    bundle: { playbackUri: string; clusters: never[]; turns: never[]; diarizationRun: null }
    getReviewBundle: jest.Mock
    regenerate: jest.Mock
    getPackStatus: jest.Mock
  } {
    const bundle = { playbackUri: 'test.mp3', clusters: [], turns: [], diarizationRun: null }
    const getReviewBundle = jest.fn().mockResolvedValue({ success: true, data: bundle })
    const regenerate = jest.fn()
    const getPackStatus = jest.fn().mockResolvedValue({
      success: true,
      data: { installed: true, progress: null, bytes: 58000000 }
    })
    Object.assign(window.api, {
      speakerIdentity: { getReviewBundle },
      speakerDiarization: { getPackStatus, regenerate }
    })
    useSettingsStore.setState({ speakerDetectionEnabled: true })
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    return { bundle, getReviewBundle, regenerate, getPackStatus }
  }

  it('keeps Space and arrows in trim and export while retaining emergency controls', async () => {
    renderRecording()
    const audio = (await screen.findByTestId('service-audio-player')).querySelector('audio')!
    audio.pause = jest.fn()
    Object.defineProperty(audio, 'duration', { value: 80 })
    fireEvent.loadedMetadata(audio)
    const deps = {
      presentPreview: jest.fn(),
      nextSlide: jest.fn(),
      setClear: jest.fn(),
      setOutputMode: jest.fn(),
      searchInputRef: { current: null },
      setBlackout: jest.fn(),
      toggleFreeze: jest.fn(),
      toast: jest.fn()
    } as unknown as GlobalKeyboardShortcutDeps
    const key = (e: KeyboardEvent): void => handleGlobalKeyDown(e, deps)
    window.addEventListener('keydown', key)
    try {
      const trim = screen.getByRole('button', { name: 'Trim' })
      trim.focus()
      await userEvent.keyboard(' ')
      expect(screen.getByRole('slider', { name: 'Trim start' })).toHaveFocus()
      await userEvent.keyboard('{ArrowRight}')
      await userEvent.keyboard('{Escape}')
      expect(screen.getByRole('button', { name: 'Trim' })).toHaveFocus()
      await userEvent.click(screen.getByTestId('service-export-menu-trigger'))
      screen.getByRole('button', { name: 'Study Guide (PDF)' }).focus()
      await userEvent.keyboard(' ')
      expect(screen.getByTestId('service-export-menu-trigger')).toHaveFocus()
      for (const isClear of [true, false]) {
        Object.assign(deps, { isClear })
        await userEvent.click(screen.getByTestId('service-export-menu-trigger'))
        screen.getByRole('button', { name: 'Study Guide (PDF)' }).focus()
        await userEvent.keyboard('{Escape}')
        expect(screen.getByTestId('service-export-menu-trigger')).toHaveFocus()
        await userEvent.click(screen.getByTestId('service-title-heading'))
        await userEvent.keyboard('{Escape}')
        expect(screen.queryByTestId('service-title-input')).toBeNull()
      }
      expect(deps.setClear).not.toHaveBeenCalled()
      expect(deps.setOutputMode).not.toHaveBeenCalled()
      screen.getByTestId('service-export-menu-trigger').focus()
      fireEvent.keyDown(document.activeElement!, { key: 'b', ctrlKey: true })
      fireEvent.keyDown(document.activeElement!, { key: 'E', ctrlKey: true, shiftKey: true })
      expect(deps.presentPreview).not.toHaveBeenCalled()
      expect(deps.nextSlide).not.toHaveBeenCalled()
      expect(deps.setBlackout).toHaveBeenCalledTimes(1)
      expect(deps.toggleFreeze).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('keydown', key)
    }
  })

  it('runs detection for saved audio without a transcript and refreshes the selected recording', async () => {
    const { bundle, getReviewBundle, regenerate } = renderRecording()
    const user = userEvent.setup()
    const button = await screen.findByRole('button', { name: 'Detect speakers' })
    const run = { status: 'COMPLETE', profileId: 'real_model_shipped' }
    let finish!: () => void
    regenerate.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve({ success: true, data: { status: 'ok', run } })
      })
    )
    await user.click(button)
    expect(regenerate).toHaveBeenCalledWith('run-1')
    expect(screen.getByTestId('transcribe-recording-button')).toBeDisabled()
    expect(button).toBeDisabled()
    getReviewBundle.mockResolvedValue({
      success: true,
      data: {
        ...bundle,
        diarizationRun: run,
        clusters: [{ id: 'one', label: 'speaker_1' }],
        turns: [{ speakerClusterId: 'one', stale: false, transcriptSegmentIds: [] }]
      }
    })
    await act(async () => finish())
    expect(getReviewBundle).toHaveBeenCalledTimes(2)
    expect(screen.getByText('1 speaker detected')).toBeInTheDocument()
    expect(screen.queryByTestId('speaker-panel-empty-state')).toBeNull()
  })

  it('rechecks a missing pack after a skipped detection and offers Settings', async () => {
    const { regenerate, getPackStatus } = renderRecording()
    const button = await screen.findByRole('button', { name: 'Detect speakers' })
    getPackStatus.mockResolvedValue({
      success: true,
      data: { installed: false, progress: null, bytes: 58000000 }
    })
    regenerate.mockResolvedValue({
      success: true,
      data: { status: 'skipped', reason: 'speaker-pack-missing' }
    })
    await userEvent.click(button)
    expect(
      (await screen.findAllByText(/Built-in speaker detection files are missing or damaged\./))
        .length
    ).toBeGreaterThanOrEqual(1)
    expect(screen.getByTestId('speaker-empty-open-settings')).toBeInTheDocument()
  })

  it('keeps detection available after a failed run and labels a manual fallback honestly', async () => {
    const { bundle, getReviewBundle, regenerate } = renderRecording()
    const user = userEvent.setup()
    const button = await screen.findByRole('button', { name: 'Detect speakers' })
    regenerate.mockResolvedValueOnce({ success: true, data: { status: 'failed' } })
    await user.click(button)
    expect(await screen.findByText(/Could not detect speakers/)).toBeInTheDocument()
    expect(button).toBeEnabled()
    const run = { status: 'COMPLETE', profileId: 'manual_baseline' }
    regenerate.mockResolvedValueOnce({ success: true, data: { status: 'ok', run } })
    getReviewBundle.mockResolvedValue({ success: true, data: { ...bundle, diarizationRun: run } })
    await user.click(button)
    expect(await screen.findByText('Only manual speaker labels are available.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Detect speakers' })).toBeEnabled()
  })

  it('blocks competing recording jobs and polls only until scheduled detection finishes', async () => {
    jest.useFakeTimers()
    try {
      const { bundle, getReviewBundle } = renderRecording()
      const run = { status: 'RUNNING', profileId: 'real_model_shipped' }
      getReviewBundle.mockResolvedValue({ success: true, data: { ...bundle, diarizationRun: run } })
      const getCurrent = jest.fn().mockResolvedValueOnce({ success: true, data: run })
      Object.assign(window.api.speakerDiarization, { getCurrent })
      await act(async () => jest.advanceTimersByTimeAsync(0))
      expect(screen.getByText('Detecting speakers…')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Detect speakers' })).toBeDisabled()
      expect(screen.getByTestId('transcribe-recording-button')).toBeDisabled()
      await act(async () => jest.advanceTimersByTimeAsync(2000))
      expect(getCurrent).toHaveBeenCalledWith('run-1')
      expect(getReviewBundle).toHaveBeenCalledTimes(1)
      const audio = document.querySelector('audio')!
      audio.currentTime = 14
      const done = { ...run, status: 'COMPLETE' }
      getCurrent.mockResolvedValue({ success: true, data: done })
      getReviewBundle.mockResolvedValue({
        success: true,
        data: {
          ...bundle,
          diarizationRun: done,
          turns: [{ stale: false, transcriptSegmentIds: [] }]
        }
      })
      await act(async () => jest.advanceTimersByTimeAsync(2000))
      await act(async () => jest.advanceTimersByTimeAsync(5000))
      expect(screen.getByText('No speakers identified.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Detect speakers' })).toBeEnabled()
      expect(document.querySelector('audio')).toBe(audio)
      expect(audio.currentTime).toBe(14)
      expect(getCurrent).toHaveBeenCalledTimes(2)
      expect(getReviewBundle).toHaveBeenCalledTimes(2)
      expect(screen.getByTestId('transcribe-recording-button')).toBeEnabled()
    } finally {
      jest.useRealTimers()
    }
  })

  it('does not reload an old recording when the operator switches services during detection', async () => {
    const { regenerate, getReviewBundle } = renderRecording()
    let finish!: () => void
    regenerate.mockReturnValue(
      new Promise((resolve) => {
        finish = () =>
          resolve({
            success: true,
            data: { status: 'ok', run: { status: 'COMPLETE', profileId: 'manual_baseline' } }
          })
      })
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Detect speakers' }))
    act(() =>
      useArchiveStore.setState({
        selectedServiceRunId: 'run-2',
        services: [{ ...SAMPLE_SERVICE, serviceRunId: 'run-2' }]
      })
    )
    await waitFor(() => expect(getReviewBundle).toHaveBeenLastCalledWith('run-2'))
    await act(async () => finish())
    expect(getReviewBundle).toHaveBeenCalledTimes(2)
  })

  describe('Voice split preview', () => {
    const preview = {
      success: true,
      data: {
        previewId: 'plan',
        groups: [
          { count: 2, startSeconds: 2.5, endSeconds: 4.5 },
          { count: 3, startSeconds: 8, endSeconds: 11 }
        ],
        excludedCount: 2
      }
    }

    async function openSpeakers(duplicates = false): Promise<{
      getReviewBundle: jest.Mock
      previewVoiceSplit: jest.Mock
      applyVoiceSplit: jest.Mock
      cancelVoiceSplit: jest.Mock
      unmount: () => void
    }> {
      const turns = Array.from({ length: 5 }, (_, i) => ({
        id: 'turn-' + i,
        speakerClusterId: 'one',
        startServiceUs: i * 2_000_000,
        endServiceUs: i * 2_000_000 + 1_500_000,
        transcriptSegmentIds: [],
        source: 'auto',
        stale: false,
        notes: null,
        overlap: false
      }))
      const getReviewBundle = jest.fn().mockResolvedValue({
        success: true,
        data: {
          playbackUri: 'test.mp3',
          diarizationRun: {
            id: 'd1',
            status: 'COMPLETE',
            versionStatus: 'CURRENT',
            serviceRunId: 'run-1',
            profileId: 'real_model_shipped'
          },
          clusters: [
            { id: 'one', label: 'speaker_1' },
            { id: 'two', label: 'speaker_2' },
            { id: 'three', label: 'speaker_3' },
            { id: 'empty', label: 'speaker_4', sourceTurnCount: 0 },
            { id: 'song', label: 'cluster_worship_song' }
          ],
          turns: [
            ...turns,
            {
              ...turns[0],
              id: 'host',
              speakerClusterId: 'three',
              startServiceUs: 12e6,
              endServiceUs: 14e6
            },
            { ...turns[0], id: 'obsolete', speakerClusterId: 'empty', stale: true },
            ...turns.map((t, i) => ({
              ...t,
              id: 'other-' + i,
              speakerClusterId: 'two',
              overlap: i === 0,
              notes: i === 1 ? 'reviewed' : null
            }))
          ],
          participants: [
            { id: 'p', displayLabel: 'Host' },
            ...(duplicates
              ? [
                  { id: 'p1', displayLabel: 'Alex', personId: 'a1' },
                  { id: 'p2', displayLabel: 'Alex', personId: 'a2' }
                ]
              : [])
          ],
          assignments: [
            ...(duplicates
              ? [
                  {
                    id: 'as1',
                    scope: 'CLUSTER',
                    speakerClusterId: 'one',
                    serviceParticipantId: 'p1'
                  },
                  {
                    id: 'as2',
                    scope: 'CLUSTER',
                    speakerClusterId: 'two',
                    serviceParticipantId: 'p2'
                  }
                ]
              : []),
            { id: 'link', scope: 'CLUSTER', speakerClusterId: 'three', serviceParticipantId: 'p' }
          ]
        }
      })
      const api = {
        previewVoiceSplit: jest.fn().mockResolvedValue(preview),
        applyVoiceSplit: jest.fn().mockResolvedValue({ success: true, data: true }),
        cancelVoiceSplit: jest.fn().mockResolvedValue({ success: true, data: true })
      }
      Object.assign(window.api, { speakerIdentity: { getReviewBundle }, speakerDiarization: api })
      useSettingsStore.setState({ speakerDetectionEnabled: true })
      const view = render(
        <ToastProvider>
          <ArchiveWorkspace />
        </ToastProvider>
      )
      await userEvent.click(await screen.findByTestId('speakers-popover-trigger'))
      return { ...api, getReviewBundle, unmount: view.unmount }
    }

    it('hides empty historical speakers after moving their final turn', async () => {
      await openSpeakers()
      expect(screen.queryByTestId('link-speaker-empty')).toBeNull()
      expect(screen.queryByRole('button', { name: /into Speaker 4/ })).toBeNull()
      expect(screen.getByTestId('speakers-popover-trigger')).toHaveTextContent('Speakers (3)')
    })

    it('disambiguates two linked people for the picker, service name and merge targets', async () => {
      await openSpeakers(true)
      const mergeClusters = jest.fn().mockResolvedValue({ success: true })
      Object.assign(window.api.speakerDiarization, { mergeClusters })
      expect(screen.getByRole('button', { name: 'Manage link for Alex · Speaker 1' })).toBeVisible()
      expect(screen.getByRole('button', { name: 'Merge Host into Alex · Speaker 1' })).toBeVisible()
      await userEvent.click(
        screen.getByRole('button', { name: 'Merge Host into Alex · Speaker 2' })
      )
      expect(mergeClusters).toHaveBeenCalledWith({
        sourceClusterId: 'three',
        targetClusterId: 'two'
      })
      await userEvent.click(screen.getByTestId('name-speaker-two'))
      expect(screen.getByLabelText('Name for this service')).toHaveValue('Alex')
    })

    it('requires a new selection after a stale merge and discards canceled edits', async () => {
      await openSpeakers()
      await userEvent.keyboard('{Escape}')
      const changeDirectoryPerson = jest.fn().mockResolvedValue({ success: false })
      const listPersons = jest.fn().mockResolvedValue({
        success: true,
        data: ['source', 'keep', 'legacy'].map((id) => ({
          id,
          displayName: id === 'legacy' ? 'speaker_1' : 'Alex',
          status: 'ACTIVE',
          role: 'host',
          updatedAt: new Date(),
          deletionGeneration: 0
        }))
      })
      Object.assign(window.api.speakerIdentity, { listPersons, changeDirectoryPerson })
      const people = screen.getByRole('button', { name: 'Manage people' })
      await userEvent.click(people)
      await userEvent.click(await screen.findByTestId('speaker-person-picker-select-source'))
      await userEvent.click(screen.getByText('Merge into another person…'))
      expect(screen.queryByTestId('speaker-person-picker-select-source')).toBeNull()
      await userEvent.click(screen.getByTestId('speaker-person-picker-select-legacy'))
      expect(screen.queryByText('Confirm merge')).toBeNull()
      expect(screen.getByRole('alert')).toHaveTextContent('reserved')
      await userEvent.click(screen.getByText('Choose another person'))
      await userEvent.click(screen.getByTestId('speaker-person-picker-select-keep'))
      expect(changeDirectoryPerson).not.toHaveBeenCalled()
      const confirm = screen.getByText('Confirm merge')
      expect(confirm).toBeDisabled()
      await waitFor(() => expect(confirm).toBeEnabled())
      fireEvent.click(confirm, { detail: 2 })
      expect(changeDirectoryPerson).not.toHaveBeenCalled()
      confirm.focus()
      await userEvent.keyboard('{Enter}')
      expect(changeDirectoryPerson).toHaveBeenCalledTimes(1)
      await userEvent.click(await screen.findByText('Reload people'))
      expect(listPersons).toHaveBeenCalledTimes(2)
      expect(screen.queryByText('Confirm merge')).toBeNull()
      await userEvent.click(await screen.findByTestId('speaker-person-picker-select-keep'))
      await userEvent.keyboard('{Escape}')
      expect(changeDirectoryPerson).toHaveBeenCalledTimes(1)
      expect(people).toHaveFocus()
    })
    it('links only the chosen duplicate through the focused picker and reloads the assignment', async () => {
      const { getReviewBundle } = await openSpeakers()
      const reviewClusterIdentity = jest
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'updated' } })
      const listPersons = jest.fn().mockResolvedValue({
        success: true,
        data: ['first', 'second'].map((id) => ({
          id,
          displayName: 'Alex',
          status: 'ACTIVE',
          role: 'host'
        }))
      })
      const grantConsent = jest.fn()
      Object.assign(window.api.speakerIdentity, {
        listPersons,
        reviewClusterIdentity,
        grantConsent
      })
      const trigger = screen.getByTestId('link-speaker-one')
      await userEvent.click(trigger)
      const query = await screen.findByTestId('speaker-person-picker-search')
      expect(query).toHaveFocus()
      await userEvent.type(query, 'Alex')
      expect(reviewClusterIdentity).not.toHaveBeenCalled()
      await userEvent.click(await screen.findByTestId('speaker-person-picker-select-second'))
      expect(reviewClusterIdentity).toHaveBeenCalledWith({
        clusterId: 'one',
        serviceRunId: 'run-1',
        diarizationRunId: 'd1',
        expectedAssignmentId: null,
        expectedPersonId: null,
        change: { kind: 'link', personId: 'second' }
      })
      await waitFor(() => expect(trigger).toHaveFocus())
      expect(getReviewBundle).toHaveBeenCalledTimes(2)
      expect(grantConsent).not.toHaveBeenCalled()
    })

    it('keeps naming scoped to this service and uses the reviewed assignment when correcting', async () => {
      await openSpeakers()
      const reviewClusterIdentity = jest
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'next' } })
      const listPersons = jest.fn()
      Object.assign(window.api.speakerIdentity, { reviewClusterIdentity, listPersons })
      await userEvent.click(screen.getByTestId('name-speaker-three'))
      const label = screen.getByLabelText('Name for this service')
      await userEvent.clear(label)
      await userEvent.type(label, 'Guest{Enter}')
      expect(reviewClusterIdentity).toHaveBeenCalledWith(
        expect.objectContaining({
          clusterId: 'three',
          expectedAssignmentId: 'link',
          change: { kind: 'name', displayLabel: 'Guest' }
        })
      )
      expect(listPersons).not.toHaveBeenCalled()
    })

    it('plays both groups on the existing audio-only player and commits only on explicit confirmation', async () => {
      const api = await openSpeakers()
      expect(screen.getByTestId('preview-voice-split-two')).toBeDisabled()
      expect(screen.queryByTestId('preview-voice-split-three')).toBeNull()
      expect(screen.queryByTestId('preview-voice-split-song')).toBeNull()
      const audio = document.querySelector('audio')!
      Object.defineProperty(audio, 'readyState', { value: 4 })
      audio.play = jest.fn().mockResolvedValue(undefined)
      audio.pause = jest.fn()
      await userEvent.click(screen.getByTestId('preview-voice-split-one'))
      expect(api.previewVoiceSplit).toHaveBeenCalledWith({
        requestId: expect.any(String),
        clusterId: 'one',
        serviceRunId: 'run-1',
        diarizationRunId: 'd1'
      })
      expect(screen.getByText(/2 turns excluded/)).toBeVisible()
      await userEvent.click(screen.getByTestId('voice-split-example-1'))
      expect(audio.currentTime).toBe(2.5)
      audio.currentTime = 4.5
      fireEvent.timeUpdate(audio)
      expect(audio.pause).toHaveBeenCalled()
      await userEvent.click(screen.getByTestId('voice-split-example-2'))
      expect(audio.currentTime).toBe(8)
      expect(audio.play).toHaveBeenCalledTimes(2)
      expect(api.applyVoiceSplit).not.toHaveBeenCalled()
      await userEvent.click(screen.getByTestId('confirm-voice-split'))
      expect(api.applyVoiceSplit).toHaveBeenCalledWith({ previewId: 'plan' })
      expect(api.getReviewBundle).toHaveBeenCalledTimes(2)
      expect(screen.queryByTestId('confirm-voice-split')).toBeNull()
      expect(screen.getByLabelText('Close speakers menu')).toHaveFocus()
      expect(audio.pause).toHaveBeenCalled()
    })

    it.each(['cancel', 'escape', 'switch', 'unmount'])(
      'discards late results after %s',
      async (action) => {
        const api = await openSpeakers()
        let finish!: () => void
        api.previewVoiceSplit.mockReturnValue(
          new Promise((resolve) => {
            finish = () => resolve(preview)
          })
        )
        await userEvent.click(screen.getByTestId('preview-voice-split-one'))
        if (action === 'cancel') await userEvent.click(screen.getByTestId('cancel-voice-split'))
        if (action === 'escape') expect(fireEvent.keyDown(document, { key: 'Escape' })).toBe(false)
        if (action === 'unmount') api.unmount()
        if (action === 'switch')
          act(() =>
            useArchiveStore.setState({
              selectedServiceRunId: 'run-2',
              services: [{ ...SAMPLE_SERVICE, serviceRunId: 'run-2' }]
            })
          )
        await act(async () => finish())
        expect(api.cancelVoiceSplit).toHaveBeenCalledWith({
          requestId: api.previewVoiceSplit.mock.calls[0][0].requestId
        })
        expect(screen.queryByTestId('confirm-voice-split')).toBeNull()
        expect(api.applyVoiceSplit).not.toHaveBeenCalled()
      }
    )

    it('keeps Space inside the speaker controls after cancelling a split', async () => {
      await openSpeakers()
      await userEvent.click(screen.getByTestId('preview-voice-split-one'))
      await userEvent.click(screen.getByTestId('cancel-voice-split'))
      expect(screen.getByLabelText('Close speakers menu')).toHaveFocus()
      const deps = {
        presentPreview: jest.fn(),
        nextSlide: jest.fn(),
        setBlackout: jest.fn(),
        toggleFreeze: jest.fn(),
        toast: jest.fn()
      } as unknown as GlobalKeyboardShortcutDeps
      const key = (e: KeyboardEvent): void => handleGlobalKeyDown(e, deps)
      window.addEventListener('keydown', key)
      try {
        await userEvent.keyboard(' ')
        expect(deps.presentPreview).not.toHaveBeenCalled()
        const trigger = screen.getByTestId('speakers-popover-trigger')
        fireEvent.keyDown(trigger, { key: 'ArrowRight' })
        expect(deps.nextSlide).not.toHaveBeenCalled()
        fireEvent.keyDown(trigger, { key: 'b', ctrlKey: true })
        fireEvent.keyDown(trigger, { key: 'E', ctrlKey: true, shiftKey: true })
        expect(deps.setBlackout).toHaveBeenCalledTimes(1)
        expect(deps.toggleFreeze).toHaveBeenCalledTimes(1)
      } finally {
        window.removeEventListener('keydown', key)
      }
      expect(screen.getByTestId('speakers-popover-trigger')).toHaveFocus()
    })

    it('rejects malformed groups and refuses to reuse a stale preview', async () => {
      const api = await openSpeakers()
      api.previewVoiceSplit.mockResolvedValueOnce({
        success: true,
        data: { ...preview.data, groups: [] }
      })
      await userEvent.click(screen.getByTestId('preview-voice-split-one'))
      expect(screen.queryByTestId('confirm-voice-split')).toBeNull()
      await userEvent.click(screen.getByTestId('cancel-voice-split'))
      api.applyVoiceSplit.mockResolvedValue({
        success: false,
        error: { message: 'Preview expired.' }
      })
      await userEvent.click(screen.getByTestId('preview-voice-split-one'))
      await userEvent.click(screen.getByTestId('confirm-voice-split'))
      expect(await screen.findByText('Preview expired.')).toBeVisible()
      expect(screen.queryByTestId('confirm-voice-split')).toBeNull()
      expect(api.getReviewBundle).toHaveBeenCalledTimes(2)
    })
  })

  it('renders unified 3-zone layout without removed legacy chrome or epistemic badges', () => {
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    expect(screen.getByTestId('archive-workspace')).toBeInTheDocument()
    expect(screen.getByTestId('archive-sidebar')).toBeInTheDocument()
    expect(screen.getByTestId('service-header-bar')).toBeInTheDocument()
    expect(screen.getByTestId('service-inspector-pane')).toBeInTheDocument()
    expect(screen.getByTestId('service-title-heading')).toHaveTextContent('Sunday Service')
    expect(screen.getByTestId('copy-recap-button')).toBeInTheDocument()

    // Legacy removed chrome must be gone
    expect(screen.queryByText(/Saved & Collections/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Analysis & notes/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Retention off/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/FACTUAL/i)).not.toBeInTheDocument()
  })

  it.each([null, 'Speaker reassigned during review'])(
    'protects reviewed interruptions on the mounted recording timeline (%s)',
    async (notes) => {
      const createdAt = new Date(5000)
      const { bundle } = renderRecording()
      Object.assign(bundle, {
        clusters: ['1', '2'].map((id) => ({ id, label: 'speaker_' + id, createdAt })),
        turns: [0, 1, 2].map((i) => ({
          id: String(i),
          startServiceUs: [0, 10000000, 10500000][i],
          endServiceUs: [10000000, 10500000, 20000000][i],
          source: 'auto',
          speakerClusterId: i === 1 ? '2' : '1',
          notes: i === 1 ? notes : null,
          createdAt,
          transcriptSegmentIds: []
        }))
      })
      const audio = (await screen.findByTestId('service-audio-player')).querySelector('audio')!
      Object.defineProperty(audio, 'duration', { value: 3600 })
      fireEvent.loadedMetadata(audio)
      expect(screen.getAllByTitle('Speaker 1')).toHaveLength(notes ? 2 : 1)
      expect(screen.queryAllByTitle('Speaker 2')).toHaveLength(notes ? 1 : 0)
    }
  )

  it('uses the raw voice for seeking while grouping colours and reveals detail on resize', () => {
    const timeline = [
      { startSeconds: 0, endSeconds: 10, automaticVoiceId: '1', label: 'Speaker 1', color: 'blue' },
      {
        startSeconds: 10,
        endSeconds: 10.5,
        automaticVoiceId: '2',
        label: 'Speaker 2',
        color: 'orange'
      },
      {
        startSeconds: 10.5,
        endSeconds: 20,
        automaticVoiceId: '1',
        label: 'Speaker 1',
        color: 'blue'
      }
    ]
    const view = (): React.JSX.Element => (
      <ServiceAudioPlayer
        playbackUri="test.mp3"
        seekSeconds={null}
        seekRequestId={0}
        speakerSegments={timeline}
      />
    )
    jest.mocked(useElementWidth).mockReturnValue(450)
    const { container, rerender } = render(view())
    const audio = container.querySelector('audio')!
    Object.defineProperty(audio, 'duration', { value: 300 })
    fireEvent.loadedMetadata(audio)
    expect(screen.queryByTitle('Speaker 2')).toBeNull()
    const slider = screen.getByRole('slider', { name: 'Audio timeline' })
    fireEvent.change(slider, { target: { value: '10.2' } })
    expect(audio.currentTime).toBe(10.2)
    expect(slider).toHaveAttribute('aria-valuetext', '0:10 · Speaker 2')
    jest.mocked(useElementWidth).mockReturnValue(1300)
    rerender(view())
    expect(screen.getByTitle('Speaker 2')).toBeInTheDocument()
    expect(audio.currentTime).toBe(10.2)
  })

  it('pauses hidden review audio without resetting its position', () => {
    const player = (hidden: boolean): React.JSX.Element => (
      <ServiceAudioPlayer
        playbackUri="test.mp3"
        hidden={hidden}
        seekSeconds={null}
        seekRequestId={0}
      />
    )
    const { container, rerender } = render(player(false))
    const audio = container.querySelector('audio')!
    Object.defineProperty(audio, 'paused', { value: false })
    audio.pause = jest.fn()
    audio.currentTime = 12
    rerender(player(true))
    expect(audio.pause).toHaveBeenCalledTimes(1)
    rerender(player(false))
    expect(container.querySelector('audio')).toBe(audio)
    expect(audio.currentTime).toBe(12)
  })

  it('switches compact panes and restores the independent wide layout without remounting playback or inspector', async () => {
    const user = userEvent.setup()
    const view = (): React.JSX.Element => (
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    const { rerender } = render(view())
    const player = screen.getByTestId('service-audio-player-empty')
    const inspector = screen.getByTestId('service-inspector-pane')
    await user.click(screen.getByTestId('archive-toggle-left'))
    await user.click(screen.getByTestId('archive-toggle-right'))
    jest.mocked(useElementWidth).mockReturnValue(456)
    rerender(view())
    expect(screen.getByTestId('archive-sidebar')).toBeVisible()
    expect(player.closest('.hidden')).not.toBeNull()
    await user.click(screen.getByTestId('archive-service-row'))
    expect(screen.getByRole('radio', { name: 'Transcript' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    expect(screen.getByTestId('service-audio-player-empty')).toBe(player)
    await user.click(screen.getByRole('radio', { name: 'Inspector' }))
    expect(screen.getByTestId('service-inspector-pane')).toBe(inspector)
    jest.mocked(useElementWidth).mockReturnValue(1200)
    rerender(view())
    expect(screen.queryByTestId('archive-sidebar')).toBeNull()
    expect(screen.getByTestId('service-audio-player-empty')).toBe(player)
    expect(screen.getByTestId('service-inspector-pane')).toBe(inspector)
  })

  it('splits a single speaker from the first turn after a pause on the same line', async () => {
    Object.assign(window.api.serviceTranscript, {
      getSessionForRun: jest.fn().mockResolvedValue({ success: true, data: { id: 'session' } }),
      listSegments: jest.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'line', sequence: 1, text: 'One speaker', startServiceUs: 0 }]
      })
    })
    const splitClusterFromTurn = jest.fn().mockResolvedValue({ success: true })
    Object.assign(window.api, { speakerDiarization: { splitClusterFromTurn } })
    Object.assign(window.api.speakerIdentity, {
      getReviewBundle: jest.fn().mockResolvedValue({
        success: true,
        data: {
          playbackUri: 'test.mp3',
          clusters: [
            { id: 'one', label: 'speaker_1' },
            { id: 'song', label: 'cluster_worship_song' },
            { id: 'unknown', label: 'unknown' }
          ],
          turns: [2, 0].map((start) => ({
            id: 'turn-' + start,
            speakerClusterId: 'one',
            transcriptSegmentIds: ['line'],
            startServiceUs: start * 1000000,
            endServiceUs: (start + 1) * 1000000
          }))
        }
      })
    })
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    await userEvent.click(await screen.findByLabelText('Assign new speaker from here forward'))
    expect(splitClusterFromTurn).toHaveBeenCalledWith({ turnId: 'turn-0', scope: 'same_cluster' })
    expect(await screen.findByRole('button', { name: 'Speakers (1)' })).toBeVisible()
  })

  it('keeps successive speakers in order and marks group speech without offering a split', async () => {
    Object.assign(window.api.serviceTranscript, {
      getSessionForRun: jest.fn().mockResolvedValue({ success: true, data: { id: 'session' } }),
      listSegments: jest.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'seg', sequence: 1, text: 'Panel discussion', startServiceUs: 0 }]
      })
    })
    const turn = { transcriptSegmentIds: ['seg'], speakerClusterId: 'one', startServiceUs: 0 }
    Object.assign(window.api.speakerIdentity, {
      getReviewBundle: jest.fn().mockResolvedValue({
        success: true,
        data: {
          playbackUri: 'test.mp3',
          recordingOriginUs: 500000,
          clusters: [
            { id: 'one', label: 'speaker_1' },
            { id: 'two', label: 'speaker_2' }
          ],
          turns: [
            { ...turn, id: 'last', speakerClusterId: 'two', startServiceUs: 2000000 },
            {
              ...turn,
              id: 'group',
              speakerClusterId: null,
              startServiceUs: 1000000,
              endServiceUs: 2000000,
              overlap: true
            },
            { ...turn, id: 'first' },
            { ...turn, id: 'stale', stale: true, overlap: true }
          ],
          participants: [{ id: 'host', displayLabel: 'Host' }],
          assignments: [
            { id: 'a', scope: 'TURN', speakerTurnId: 'first', serviceParticipantId: 'host' }
          ]
        }
      })
    })
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    expect(await screen.findByText('Host → Multiple speakers → Speaker 2')).toBeVisible()
    expect(screen.getAllByText('Panel discussion')).toHaveLength(1)
    expect(screen.queryByLabelText('Assign new speaker from here forward')).toBeNull()
    const player = screen.getByTestId('service-audio-player').querySelector('audio')!
    Object.defineProperty(player, 'duration', { value: 10 })
    fireEvent.loadedMetadata(player)
    expect(screen.getByTitle('Multiple speakers')).toHaveStyle({ left: '5%', width: '10%' })
    await userEvent.click(screen.getByRole('button', { name: 'Speakers (2)' }))
    expect(
      within(screen.getByTestId('speakers-popover')).getByText('Multiple speakers')
    ).toBeVisible()
  })

  it('opens the saved transcript marker even without a recording', async () => {
    jest.mocked(useElementWidth).mockReturnValue(456)
    useSettingsStore.setState({ reviewMarkers: { 'run-1': ['seg-1'] } })
    Object.assign(window.api.serviceTranscript, {
      getSessionForRun: jest.fn().mockResolvedValue({ success: true, data: { id: 'session' } }),
      listSegments: jest.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'seg-1', sequence: 1, text: 'Saved moment', startServiceUs: 1000000 }]
      })
    })
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    await user.click(screen.getByRole('radio', { name: 'Transcript' }))
    const search = await screen.findByPlaceholderText('Find in transcript…')
    const jump = jest.fn()
    const previous = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = jump
    try {
      for (const filter of ['missing', 'Saved', 'missing']) {
        await user.clear(search)
        await user.type(search, filter)
        expect(search).toHaveValue(filter)
        if (filter === 'missing') expect(screen.queryByTestId('transcript-segment-row')).toBeNull()
        await user.click(screen.getByRole('radio', { name: 'Inspector' }))
        await user.click(await screen.findByText('Markers (1)'))
        jump.mockClear()
        await user.click(
          within(screen.getByTestId('marker-item')).getByRole('button', { name: '00:01' })
        )
        expect(screen.getByRole('radio', { name: 'Transcript' })).toHaveAttribute(
          'aria-checked',
          'true'
        )
        expect(search).toHaveValue(filter === 'missing' ? '' : filter)
        expect(screen.getByTestId('transcript-segment-row').closest('.hidden')).toBeNull()
        expect(jump).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
      }
    } finally {
      HTMLElement.prototype.scrollIntoView = previous
    }
  })

  it('disables timestamp navigation when the service has no recording', async () => {
    jest.mocked(useElementWidth).mockReturnValue(456)
    const user = userEvent.setup()
    jest.mocked(window.api.serviceEvents.list).mockResolvedValue({
      success: true,
      data: [
        {
          eventType: 'AGENDA_ITEM_DISPLAYED',
          id: 'evt',
          startMs: 1500,
          payload: { itemType: 'song', title: 'Opening hymn', itemId: 'song' }
        }
      ]
    } as Awaited<ReturnType<typeof window.api.serviceEvents.list>>)
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    await user.click(screen.getByRole('radio', { name: 'Inspector' }))
    expect(await screen.findByRole('button', { name: /Opening hymn/ })).toBeDisabled()
  })

  it('leaves the list reachable without a selection', () => {
    jest.mocked(useElementWidth).mockReturnValue(659)
    useArchiveStore.setState({ services: [], selectedServiceRunId: null })
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    expect(screen.getByTestId('archive-sidebar')).toBeVisible()
    expect(screen.getByRole('radio', { name: 'Transcript' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Inspector' })).toBeDisabled()
  })

  it('collapses left and right panes independently and hides Find in transcript when empty', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    expect(screen.queryByTestId('transcript-search-input')).not.toBeInTheDocument()
    expect(screen.getByTestId('transcript-empty-state')).toBeInTheDocument()

    await user.click(screen.getByTestId('archive-toggle-left'))
    expect(screen.queryByTestId('archive-sidebar')).not.toBeInTheDocument()

    await user.click(screen.getByTestId('archive-toggle-right'))
    expect(screen.getByTestId('service-inspector-pane').closest('.hidden')).not.toBeNull()
  })

  it('shows strict SLM gate in Summary tab and routes to AI Settings when clicked', async () => {
    const user = userEvent.setup()
    const onOpenSettings = jest.fn()
    render(
      <ToastProvider>
        <ArchiveWorkspace onOpenSettings={onOpenSettings} />
      </ToastProvider>
    )

    await user.click(screen.getByTestId('inspector-tab-summary'))
    await waitFor(() => {
      expect(screen.getByTestId('summary-slm-required')).toBeInTheDocument()
    })
    await user.click(screen.getByTestId('summary-open-ai-settings'))
    expect(onOpenSettings).toHaveBeenCalledWith('ai')
  })

  it('limits copied range recaps to complete highlights and rechecks export permission', async () => {
    const summary = { ...SAMPLE_SERVICE, trimEndMs: 2000 }
    Object.assign(window.api.serviceNotes, {
      getCurrent: jest.fn().mockResolvedValue({
        success: true,
        data: { document: { sections: [{ title: 'Full recap', blocks: [] }] } }
      })
    })
    const writeClipboardText = jest.fn().mockResolvedValue({ success: true })
    const getService = jest.fn().mockResolvedValue({ success: true, data: { summary } })
    Object.assign(window.api, { app: { writeClipboardText }, serviceArchive: { getService } })
    useArchiveStore.setState({ services: [summary] })
    useSettingsStore.setState({ reviewMarkers: { 'run-1': ['ok', 'cut'] } })
    Object.assign(window.api.serviceTranscript, {
      getSessionForRun: jest.fn().mockResolvedValue({ success: true, data: { id: 's' } }),
      listSegments: jest.fn().mockResolvedValue({
        success: true,
        data: [
          { id: 'ok', sequence: 1, text: 'Included', startServiceUs: 0, endServiceUs: 1000000 },
          {
            id: 'cut',
            sequence: 2,
            text: 'Partial',
            startServiceUs: 1000000,
            endServiceUs: 3000000
          }
        ]
      })
    })
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    await screen.findByText('Included')
    await userEvent.click(screen.getByTestId('copy-recap-button'))
    expect(writeClipboardText).toHaveBeenCalledWith(expect.stringContaining('Included'))
    expect(writeClipboardText.mock.calls[0][0]).not.toMatch(/Partial|Full recap/)
    getService.mockResolvedValue({
      success: true,
      data: { summary: { ...summary, mayExport: false } }
    })
    await userEvent.click(screen.getByTestId('copy-recap-button'))
    expect(writeClipboardText).toHaveBeenCalledTimes(1)
  })

  it('disables archive downloads and recap on a tombstoned service even with mayExport set', async () => {
    useArchiveStore.setState({ services: [{ ...SAMPLE_SERVICE, lifecycleState: 'TOMBSTONED' }] })
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    await act(async () => {})
    expect(screen.getByTestId('service-export-menu-trigger')).toBeDisabled()
    expect(screen.getByTestId('copy-recap-button')).toBeDisabled()
  })

  it('closes Export menu on Escape and disables raw transcript exports when empty', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    await user.click(screen.getByTestId('service-export-menu-trigger'))
    expect(screen.getByTestId('service-export-menu')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Raw Transcript (Markdown)' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Raw Transcript (JSON)' })).toBeDisabled()

    await user.keyboard('{Escape}')
    expect(screen.queryByTestId('service-export-menu')).not.toBeInTheDocument()
  })

  const evidence = {
    serviceRunId: 'run-2',
    kind: 'scripture',
    label: 'Romans 12:2',
    startServiceUs: 17_000_000
  }

  function searchEvidence(contextMatches: jest.Mock, trimStartMs = 0): void {
    useArchiveStore.setState({
      services: [
        SAMPLE_SERVICE,
        { ...SAMPLE_SERVICE, serviceRunId: 'run-2', title: 'Evening', trimStartMs }
      ],
      selectService: async (selectedServiceRunId) =>
        useArchiveStore.setState({ selectedServiceRunId })
    })
    Object.assign(window.api, { serviceArchive: { contextMatches } })
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )
    fireEvent.change(screen.getByTestId('archive-search-input'), { target: { value: 'Romans' } })
  }

  it.each([1200, 456])(
    'jumps to original recording time across services at width %i without a transcript',
    async (width) => {
      jest.mocked(useElementWidth).mockReturnValue(width)
      const contextMatches = jest.fn().mockResolvedValue({
        success: true,
        data: [
          evidence,
          { ...evidence, kind: 'series', label: 'Romans study', startServiceUs: null }
        ]
      })
      Object.assign(window.api.speakerIdentity, {
        getReviewBundle: async (id: string) => ({
          success: true,
          data: { playbackUri: id + '.mp3', recordingOriginUs: 2_000_000, clusters: [], turns: [] }
        })
      })
      searchEvidence(contextMatches, 5000)
      const jump = await screen.findByTestId('archive-context-jump')
      expect(contextMatches).toHaveBeenCalledWith('Romans')
      expect(screen.getByText('series · Romans study')).toBeVisible()
      expect(screen.getAllByTestId('archive-service-row')).toHaveLength(1)
      const old = screen.getByTestId('service-audio-player').querySelector('audio')!
      fireEvent.click(jump)
      await waitFor(() =>
        expect(screen.getByTestId('service-audio-player').querySelector('audio')).toHaveAttribute(
          'src',
          'run-2.mp3'
        )
      )
      const audio = screen.getByTestId('service-audio-player').querySelector('audio')!
      expect(audio.closest('.hidden')).toBeNull()
      Object.defineProperty(audio, 'duration', { value: 80 })
      fireEvent.loadedMetadata(audio)
      expect(audio.currentTime).toBe(15)
      expect(old.currentTime).toBe(0)
      expect(audio.paused).toBe(true)
    }
  )

  it('jumps to a repeat when the recording started after the first match', async () => {
    Object.assign(window.api.speakerIdentity, {
      getReviewBundle: async (id: string) => ({
        success: true,
        data: { playbackUri: id + '.mp3', recordingOriginUs: 14_000_000, clusters: [], turns: [] }
      })
    })
    searchEvidence(
      jest.fn().mockResolvedValue({
        success: true,
        data: [
          { ...evidence, startServiceUs: 12_345_000, laterServiceUs: [13_000_000, 15_000_000] }
        ]
      })
    )
    fireEvent.click(await screen.findByTestId('archive-context-jump'))
    await waitFor(() =>
      expect(screen.getByTestId('service-audio-player').querySelector('audio')).toHaveAttribute(
        'src',
        'run-2.mp3'
      )
    )
    const audio = screen.getByTestId('service-audio-player').querySelector('audio')!
    Object.defineProperty(audio, 'duration', { value: 80 })
    fireEvent.loadedMetadata(audio)
    expect(audio.currentTime).toBe(1)
    expect(await screen.findByText(/Jumped to the repeat/)).toBeVisible()
  })

  it('reports missing and trimmed evidence without seeking to the nearest boundary', async () => {
    const contextMatches = jest.fn().mockResolvedValue({
      success: true,
      data: [{ ...evidence, serviceRunId: 'run-1' }, evidence]
    })
    Object.assign(window.api.speakerIdentity, {
      getReviewBundle: async (id: string) => ({
        success: true,
        data: id === 'run-1' ? null : { playbackUri: 'test.mp3', clusters: [], turns: [] }
      })
    })
    searchEvidence(contextMatches, 20_000)
    const [missing, trimmed] = await screen.findAllByTestId('archive-context-jump')
    fireEvent.click(missing!)
    expect(await screen.findByText('This recording is unavailable.')).toBeVisible()
    fireEvent.click(trimmed!)
    expect(await screen.findByText('This match is outside the selected range.')).toBeVisible()
    const audio = screen.getByTestId('service-audio-player').querySelector('audio')!
    Object.defineProperty(audio, 'duration', { value: 80 })
    fireEvent.loadedMetadata(audio)
    audio.currentTime = 31
    fireEvent.click(trimmed!)
    expect(audio.currentTime).toBe(31)
  })

  it('discards late context responses and cancels a pending seek when another service is selected', async () => {
    let finish!: () => void
    const contextMatches = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ success: true, data: [evidence] })
          })
      )
      .mockResolvedValue({
        success: true,
        data: [{ ...evidence, kind: 'theme', label: 'Renewal' }]
      })
    Object.assign(window.api.speakerIdentity, {
      getReviewBundle: async (id: string) => ({
        success: true,
        data: { playbackUri: id + '.mp3', clusters: [], turns: [] }
      })
    })
    searchEvidence(contextMatches)
    await waitFor(() => expect(contextMatches).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByTestId('archive-search-input'), { target: { value: 'Renewal' } })
    const jump = await screen.findByTestId('archive-context-jump')
    await act(async () => finish())
    expect(screen.getByTestId('archive-context-match')).toHaveTextContent('Renewal')
    fireEvent.click(jump)
    await waitFor(() =>
      expect(screen.getByTestId('service-audio-player').querySelector('audio')).toHaveAttribute(
        'src',
        'run-2.mp3'
      )
    )
    act(() => useArchiveStore.setState({ selectedServiceRunId: 'run-1' }))
    await waitFor(() =>
      expect(screen.getByTestId('service-audio-player').querySelector('audio')).toHaveAttribute(
        'src',
        'run-1.mp3'
      )
    )
    const audio = screen.getByTestId('service-audio-player').querySelector('audio')!
    Object.defineProperty(audio, 'duration', { value: 80 })
    fireEvent.loadedMetadata(audio)
    expect(audio.currentTime).toBe(0)
  })

  it('keeps contextual matches and indicates when text search failed', async () => {
    useArchiveStore.setState({ runSearch: useArchiveStore.getInitialState().runSearch })
    searchEvidence(jest.fn().mockResolvedValue({ success: true, data: [evidence] }))
    Object.assign(window.api.serviceArchive, {
      search: jest.fn().mockResolvedValue({ success: false, error: { message: 'unavailable' } })
    })
    await screen.findByText('Text search unavailable.')
    expect(screen.getByTestId('archive-context-match')).toHaveTextContent('Romans 12:2')
  })

  it('combines transcript hits with context and immediately hides both when the query changes', async () => {
    useArchiveStore.setState({ runSearch: useArchiveStore.getInitialState().runSearch })
    const contextMatches = jest.fn().mockResolvedValue({ success: true, data: [evidence] })
    searchEvidence(contextMatches)
    const search = jest.fn().mockResolvedValue({
      success: true,
      data: {
        hits: [
          {
            serviceRunId: 'run-1',
            sourceKey: 'notes',
            sources: ['semantic', 'structured'],
            snippet: 'Unrelated document ID'
          },
          {
            serviceRunId: 'run-1',
            sourceKey: 'transcript',
            sources: ['lexical'],
            snippet: 'Reading from Romans'
          },
          {
            serviceRunId: evidence.serviceRunId,
            sourceKey: 'notes',
            sources: ['lexical'],
            snippet: 'Document: confidential'
          }
        ],
        facets: { sourceKey: [], serviceRunId: [] },
        partial: { postFiltered: false }
      }
    })
    Object.assign(window.api.serviceArchive, { search })
    await screen.findByText('Reading from Romans')
    expect(screen.queryByText(/confidential|Unrelated document ID/)).toBeNull()
    expect(screen.getByTestId('archive-context-match')).toHaveTextContent('Romans 12:2')
    expect(screen.getAllByTestId('archive-service-row')).toHaveLength(2)
    expect(search).toHaveBeenCalledTimes(1)
    expect(contextMatches).toHaveBeenCalledTimes(1)
    fireEvent.change(screen.getByTestId('archive-search-input'), { target: { value: 'unrelated' } })
    expect(screen.queryByTestId('archive-context-match')).toBeNull()
    expect(screen.queryByText('Reading from Romans')).toBeNull()
  })

  it('removes corrected evidence and preserves title search if context lookup fails', async () => {
    const contextMatches = jest
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: [{ ...evidence, kind: 'speaker', label: 'Romans' }]
      })
      .mockRejectedValue(new Error())
    searchEvidence(contextMatches)
    await screen.findByTestId('archive-context-match')
    act(() => useArchiveStore.setState({ services: [{ ...SAMPLE_SERVICE, title: 'Romans' }] }))
    expect(screen.queryByTestId('archive-context-match')).toBeNull()
    await screen.findByText('Context search unavailable.')
    expect(screen.getByTestId('archive-service-row')).toHaveTextContent('Romans')
  })

  it('keeps the sidebar mounted while searching and toggles filter panel', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ArchiveWorkspace />
      </ToastProvider>
    )

    await user.type(screen.getByTestId('archive-search-input'), 'Sun')
    expect(screen.getByTestId('archive-sidebar')).toBeInTheDocument()

    await user.click(screen.getByTestId('archive-filters-toggle'))
    expect(screen.getByLabelText('Filter from date')).toBeInTheDocument()
  })
})
