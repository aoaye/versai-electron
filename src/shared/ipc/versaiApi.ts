import type { AsrPackId, AsrPackStatus } from '../transcription/modelPacks'
import type { AudioCaptureStats } from '../audioCapture'
import type { VadSnapshot } from '../audioVad'
import type {
  TranscriptionConfig,
  TranscriptionHypothesis,
  TranscriptionStatus
} from '../transcription'
import type { TranscriptionContext, TranscriptionContextLayers } from '../transcriptionContext'
import type { StabilizedTranscriptSnapshot } from '../transcriptStabilization'
import type {
  LyricTrackingLiveSongContext,
  LyricTrackingSessionSnapshot
} from '../lyricTracking/coordinator'
import type { LyricDiagnosticsSnapshot } from '../lyricTracking/diagnostics'
import type {
  ListServiceEventsOptions,
  ServiceEvent,
  ServiceEventInput,
  ServiceRun,
  StartServiceRunInput
} from '../serviceEvents'
import type {
  ClockMappingSegment,
  ClockMappingSegmentInput,
  ServiceClockSnapshot
} from '../serviceClockMapping'
import type {
  RecordingRetentionResult,
  RecordingWipeResult,
  ServiceRecordingListItem,
  ServiceRecordingMetadata,
  ServiceRecordingStatus,
  StartServiceRecordingInput
} from '../serviceRecording'
import type {
  AnalysisRun,
  AppendTranscriptCorrectionInput,
  StartAnalysisRunInput,
  TranscriptDeleteResult,
  TranscriptPruneResult,
  TranscriptSegment,
  TranscriptSession,
  TranscriptSessionExport
} from '../serviceTranscript'
import type {
  AppendTimelineOverrideInput,
  BuildTimelineResult,
  ServiceTimelineSegment,
  ServiceTimelineSummary,
  ServiceTimelineVersion,
  TimelineConflict,
  TimelineOverride
} from '../serviceUnderstanding/timeline'
import type {
  AlignmentConflict,
  AlignmentOverride,
  AlignmentPair,
  AppendAlignmentOverrideInput,
  BuildAlignmentResult,
  PlanActualAlignmentSummary,
  PlanActualAlignmentVersion,
  PlanSnapshot
} from '../serviceUnderstanding/planActual'
import type {
  AppendTopicOverrideInput,
  BuildTopicsResult,
  TopicConflict,
  TopicDetectionSummary,
  TopicDetectionVersion,
  TopicOccurrence,
  TopicOverride
} from '../serviceUnderstanding/topic'
import type {
  AppendFactOverrideInput,
  BuildFactsResult,
  FactConflict,
  FactExtractionSummary,
  FactOccurrence,
  FactOverride,
  FactVersion
} from '../serviceUnderstanding/facts'
import type {
  AppendNoteOverrideInput,
  BuildNotesResult,
  NoteOverride,
  NoteVersion
} from '../serviceUnderstanding/notes'
import type {
  DiarizationRun,
  DiarizationRunSummary,
  SpeakerCluster,
  SpeakerTurn
} from '../speakerDiarization'
import type {
  ReviewClusterIdentityInput,
  EnrollmentPurpose,
  ParticipantKind,
  Person,
  PersonRole,
  ServiceParticipant,
  SpeakerAssignment,
  SpeakerSuggestion,
  SuggestionRejectReason,
  SuggestionStatus,
  VoiceEnrollmentConsent
} from '../speakerIdentity'
import type { DiagnosticStatus, LogArea, LogLevel } from '../diagnostics'
import type {
  StructuredGenerationEngineStatus,
  StructuredGenerationModelSnapshot,
  StructuredGenerationRunResult
} from '../structuredGeneration/ipcTypes'
import type { ReferenceParseResult } from '../referenceParser'
import type { RetrievalSearchResult } from '../retrieval/retrievalProfile'
import type { ArchiveSearchQuery, ArchiveSearchResult } from '../serviceArchive/archiveSearch'
import type { ArchivedService, ArchivedServiceSummary } from '../serviceArchive/types'
import type {
  AddCollectionItemInput,
  AddCollectionItemOutcome,
  ArchiveCollection,
  ArchiveCollectionItem,
  ArchiveIntegrityReport,
  ArchiveMaintenanceRequest,
  ArchiveMaintenanceStatusRecord,
  CollectionExportManifest,
  CreateCollectionInput,
  ExportScope,
  ReorderCollectionInput,
  SavedArchiveQuery,
  SavedArchiveQueryReopenResult,
  SaveArchiveQueryInput,
  UpdateArchiveQueryInput,
  UpdateCollectionInput,
  UpdateCollectionItemInput
} from '../serviceArchive'
import type {
  AppSettings,
  AudiencePayload,
  AutosaveProbeResult,
  AutosaveSnapshot,
  AutosaveWriteResult,
  DisplayInfo,
  FavoriteScriptureInfo,
  HydratedCanonicalRef,
  IpcResponse,
  MediaFolder,
  MediaInfo,
  PlanRevision,
  RevisionInfo,
  ProjectData,
  ProjectItem,
  ProjectMetadata,
  ProjectSlide,
  ScriptureBookInfo,
  ScriptureVerseInfo,
  ScriptureSelection,
  ScriptureSelectionVerses,
  ScriptureSearchHit,
  CanonicalRef,
  SlideInfo,
  SlideUpdate,
  SongWithTags,
  StagePayload,
  StreamPayload,
  UpdateStatus,
  PivotChunkGenerationStatus,
  ChunkGenerationProgressEvent,
  ModelInstallProgressEvent,
  EmbeddingModelTier,
  RetrievalModelSnapshot
} from '../types'
import type {
  WorkspacePopoutBounds,
  WorkspacePopoutPersistedMeta,
  WorkspacePopoutRelativeBounds
} from '../workspacePopoutBounds'

export interface VersaiStreamApi {
  openWindow: (displayId?: number, options?: { transparent?: boolean }) => Promise<void>
  closeWindow: () => Promise<void>
  onSyncPayload: (callback: (payload: StreamPayload) => void) => () => void
  sendSyncPayload: (payload: StreamPayload) => void
}

export interface VersaiFsApi {
  getPathForFile: (file: File) => string
  selectDirectory: () => Promise<IpcResponse<string>>
  selectFile: (filters?: { name: string; extensions: string[] }[]) => Promise<IpcResponse<string>>
  selectFiles: (
    filters?: { name: string; extensions: string[] }[]
  ) => Promise<IpcResponse<string[]>>
  selectSavePath: (options?: {
    title?: string
    defaultPath?: string
    filters?: { name: string; extensions: string[] }[]
  }) => Promise<IpcResponse<string>>
  readFile: (path: string) => Promise<IpcResponse<string>>
  writeFile: (path: string, content: string) => Promise<IpcResponse<void>>
  readFileBuffer: (path: string) => Promise<IpcResponse<Uint8Array>>
}

export interface VersaiDisplayApi {
  getScreens: () => Promise<IpcResponse<DisplayInfo[]>>
  getPrimaryScreen: () => Promise<IpcResponse<DisplayInfo>>
  onDisplaysChanged: (callback: (displays: DisplayInfo[]) => void) => () => void
}

export interface VersaiSettingsApi {
  get: () => Promise<IpcResponse<AppSettings>>
  /**
   * Merge patch into persisted settings. Optional `clearKeys` deletes those keys
   * from the store blob (survives IPC structured-clone; `undefined` values do not).
   */
  update: (settings: Partial<AppSettings> & { clearKeys?: string[] }) => Promise<IpcResponse<void>>
}

export interface VersaiLocalControlApi {
  getStatus: () => Promise<IpcResponse<unknown>>
  getLanExposureInfo: () => Promise<IpcResponse<unknown>>
  acknowledgeLanExposure: () => Promise<IpcResponse<unknown>>
  enableLan: () => Promise<IpcResponse<unknown>>
  disableLan: () => Promise<IpcResponse<unknown>>
  startPairing: (input?: {
    scopes?: unknown
    ttlMs?: number
    displayNameHint?: string
    credentialExpiresAtMs?: number | null
  }) => Promise<IpcResponse<{ code: string; expiresAtMs: number; scopes: string[] }>>
  cancelPairing: () => Promise<IpcResponse<void>>
  listClients: () => Promise<IpcResponse<unknown[]>>
  revokeClient: (clientId: string) => Promise<IpcResponse<boolean>>
  revokeAll: () => Promise<IpcResponse<number>>
  getAudit: (limit?: number) => Promise<IpcResponse<unknown[]>>
}

export interface VersaiMidiControlApi {
  getStatus: () => Promise<IpcResponse<unknown>>
  syncPorts: (ports: unknown[]) => Promise<IpcResponse<unknown>>
  setEnabled: (enabled: boolean) => Promise<IpcResponse<unknown>>
  startLearn: () => Promise<IpcResponse<unknown>>
  cancelLearn: () => Promise<IpcResponse<unknown>>
  confirmLearn: (input: {
    commandId: string
    targetKind?: string
    targetId?: string | null
    label?: string
    feedbackEventId?: string | null
    feedbackOut?: { kind: 'cc' | 'note_on'; channel: number; data1: number } | null
    feedbackOutputPortId?: string | null
  }) => Promise<IpcResponse<unknown>>
  removeMapping: (mappingId: string) => Promise<IpcResponse<unknown>>
  attachDevice: (input: {
    bindingId: string
    portId: string
    nameHint?: string | null
    manufacturerHint?: string | null
  }) => Promise<IpcResponse<unknown>>
  ingest: (input: {
    bindingId: string
    portId: string | null
    nameHint: string | null
    manufacturerHint: string | null
    bytes: number[]
    nowMs?: number
  }) => Promise<IpcResponse<unknown>>
}

export interface VersaiLightingControlApi {
  getStatus: () => Promise<IpcResponse<unknown>>
  setEnabled: (enabled: boolean) => Promise<IpcResponse<unknown>>
  setArmed: (armed: boolean) => Promise<IpcResponse<unknown>>
  setFailSafe: (failSafe: 'hold' | 'release') => Promise<IpcResponse<unknown>>
  upsertEndpoint: (endpoint: unknown) => Promise<IpcResponse<unknown>>
  removeEndpoint: (endpointId: string) => Promise<IpcResponse<unknown>>
  upsertLook: (look: unknown) => Promise<IpcResponse<unknown>>
  removeLook: (lookId: string) => Promise<IpcResponse<unknown>>
  previewLook: (lookId: string) => Promise<IpcResponse<unknown>>
  startTest: (input: {
    lookId: string
    confirmed: boolean
    durationMs?: number
  }) => Promise<IpcResponse<unknown>>
  stopTest: () => Promise<IpcResponse<unknown>>
}

export interface VersaiTimecodeCuesApi {
  getStatus: () => Promise<IpcResponse<unknown>>
  setEnabled: (enabled: boolean) => Promise<IpcResponse<unknown>>
  armSequence: (input: {
    sequenceId: string
    serviceRunId: string
  }) => Promise<IpcResponse<unknown>>
  disarmSequence: (sequenceId?: string) => Promise<IpcResponse<unknown>>
  upsertSequence: (sequence: unknown) => Promise<IpcResponse<unknown>>
  removeSequence: (sequenceId: string) => Promise<IpcResponse<unknown>>
}

export interface VersaiAutomationWorkspaceApi {
  getSnapshot: () => Promise<IpcResponse<unknown>>
  dryRunCommand: (request: unknown) => Promise<IpcResponse<unknown>>
  dryRunCueTick: (input?: {
    sequenceId?: string
    serviceUs?: number
    nowMs?: number
  }) => Promise<IpcResponse<unknown>>
  exportBundle: () => Promise<IpcResponse<unknown>>
  previewImport: (raw: unknown) => Promise<IpcResponse<unknown>>
  applyImport: (input: {
    raw: unknown
    acceptedDiffIds: string[]
    previewToken?: string | null
  }) => Promise<IpcResponse<unknown>>
}

export interface VersaiAudioApi {
  pushFrame: (pcm16: Int16Array, capturedEndMs?: number) => void
  getStats: () => Promise<IpcResponse<AudioCaptureStats>>
  getVadSnapshot: () => Promise<IpcResponse<VadSnapshot>>
  resetVadSession: () => Promise<IpcResponse<void>>
  setConsumerPaused: (paused: boolean) => Promise<IpcResponse<void>>
}

export interface VersaiTranscriptionApi {
  listPacks: () => Promise<IpcResponse<AsrPackStatus[]>>
  installPack: (id: AsrPackId) => Promise<IpcResponse<AsrPackStatus[]>>
  removePack: (id: AsrPackId) => Promise<IpcResponse<AsrPackStatus[]>>
  start: (config?: Partial<TranscriptionConfig>) => Promise<IpcResponse<TranscriptionStatus>>
  stop: () => Promise<IpcResponse<TranscriptionStatus>>
  getStatus: () => Promise<IpcResponse<TranscriptionStatus>>
  onStatus: (callback: (status: TranscriptionStatus) => void) => () => void
  onHypothesis: (callback: (hypothesis: TranscriptionHypothesis) => void) => () => void
  getStabilized: () => Promise<IpcResponse<StabilizedTranscriptSnapshot>>
  onStabilized: (callback: (snapshot: StabilizedTranscriptSnapshot) => void) => () => void
  updateContext: (layers: TranscriptionContextLayers) => Promise<IpcResponse<TranscriptionContext>>
  getContext: () => Promise<IpcResponse<TranscriptionContext>>
}

export interface VersaiServiceEventsApi {
  startRun: (input: StartServiceRunInput) => Promise<IpcResponse<ServiceRun>>
  endRun: (runId: string, endedAt?: Date | string | number) => Promise<IpcResponse<ServiceRun>>
  discardRun: (runId: string) => Promise<IpcResponse<void>>
  append: (runId: string, event: ServiceEventInput) => Promise<IpcResponse<ServiceEvent>>
  appendBatch: (runId: string, events: ServiceEventInput[]) => Promise<IpcResponse<ServiceEvent[]>>
  getOpenRun: () => Promise<IpcResponse<ServiceRun | null>>
  list: (runId: string, options?: ListServiceEventsOptions) => Promise<IpcResponse<ServiceEvent[]>>
}

export interface VersaiServiceTranscriptApi {
  cleanUp: (
    serviceRunId: string,
    sessionId: string
  ) => Promise<IpcResponse<{ changed: number; chunks: number; rejected: number }>>
  cancelCleanup: (sessionId: string) => Promise<IpcResponse<void>>
  onCleanupProgress: (
    callback: (update: { sessionId: string; done: number; total: number }) => void
  ) => () => void
  getSessionForRun: (serviceRunId: string) => Promise<IpcResponse<TranscriptSession | null>>
  updateSegmentText?: (input: {
    segmentId: string
    text: string
  }) => Promise<IpcResponse<TranscriptSegment>>
  replaceTextInSession?: (input: {
    sessionId: string
    find: string
    replace: string
    wholeWord?: boolean
  }) => Promise<IpcResponse<{ updatedCount: number }>>
  listSegments: (
    sessionId: string,
    options?: { afterSequence?: number; limit?: number }
  ) => Promise<IpcResponse<TranscriptSegment[]>>
  appendCorrection: (
    input: AppendTranscriptCorrectionInput
  ) => Promise<IpcResponse<TranscriptSegment>>
  startAnalysisRun: (input: StartAnalysisRunInput) => Promise<IpcResponse<AnalysisRun>>
  completeAnalysisRun: (
    id: string,
    status: 'COMPLETE' | 'SUPERSEDED' | 'FAILED' | 'CANCELLED',
    failureReason?: string | null
  ) => Promise<IpcResponse<AnalysisRun>>
  listAnalysisRuns: (serviceRunId: string) => Promise<IpcResponse<AnalysisRun[]>>
  exportSession: (sessionId: string) => Promise<IpcResponse<TranscriptSessionExport>>
  deleteForRun: (serviceRunId: string) => Promise<IpcResponse<TranscriptDeleteResult>>
  pruneSaveLocal: (options?: {
    retentionDays?: number
    maxBytes?: number
  }) => Promise<IpcResponse<TranscriptPruneResult>>
}

export interface VersaiServiceTimelineApi {
  getCurrent: (serviceRunId: string) => Promise<IpcResponse<ServiceTimelineVersion | null>>
  listSegments: (
    timelineVersionId: string,
    options?: { afterSequence?: number; limit?: number }
  ) => Promise<IpcResponse<ServiceTimelineSegment[]>>
  getSummary: (serviceRunId: string) => Promise<IpcResponse<ServiceTimelineSummary | null>>
  listOverrides: (serviceRunId: string) => Promise<IpcResponse<TimelineOverride[]>>
  listConflicts: (timelineVersionId: string) => Promise<IpcResponse<TimelineConflict[]>>
  appendOverride: (input: AppendTimelineOverrideInput) => Promise<IpcResponse<TimelineOverride>>
  regenerate: (serviceRunId: string) => Promise<IpcResponse<BuildTimelineResult>>
}

export interface VersaiServicePlanAlignmentApi {
  getPlanSnapshot: (serviceRunId: string) => Promise<IpcResponse<PlanSnapshot | null>>
  getCurrent: (serviceRunId: string) => Promise<IpcResponse<PlanActualAlignmentVersion | null>>
  listPairs: (
    alignmentVersionId: string,
    options?: { afterSequence?: number; limit?: number }
  ) => Promise<IpcResponse<AlignmentPair[]>>
  getSummary: (serviceRunId: string) => Promise<IpcResponse<PlanActualAlignmentSummary | null>>
  listOverrides: (serviceRunId: string) => Promise<IpcResponse<AlignmentOverride[]>>
  listConflicts: (alignmentVersionId: string) => Promise<IpcResponse<AlignmentConflict[]>>
  appendOverride: (input: AppendAlignmentOverrideInput) => Promise<IpcResponse<AlignmentOverride>>
  regenerate: (serviceRunId: string) => Promise<IpcResponse<BuildAlignmentResult>>
}

export interface VersaiServiceTopicDetectionApi {
  getCurrent: (serviceRunId: string) => Promise<IpcResponse<TopicDetectionVersion | null>>
  listOccurrences: (
    topicVersionId: string,
    options?: { afterSequence?: number; limit?: number }
  ) => Promise<IpcResponse<TopicOccurrence[]>>
  getSummary: (serviceRunId: string) => Promise<IpcResponse<TopicDetectionSummary | null>>
  listOverrides: (serviceRunId: string) => Promise<IpcResponse<TopicOverride[]>>
  listConflicts: (topicVersionId: string) => Promise<IpcResponse<TopicConflict[]>>
  appendOverride: (input: AppendTopicOverrideInput) => Promise<IpcResponse<TopicOverride>>
  regenerate: (serviceRunId: string) => Promise<IpcResponse<BuildTopicsResult>>
  cancel: (serviceRunId: string) => Promise<IpcResponse<{ cancelled: boolean }>>
}

export interface VersaiServiceFactsApi {
  getCurrent: (serviceRunId: string) => Promise<IpcResponse<FactVersion | null>>
  listOccurrences: (
    factVersionId: string,
    options?: { afterSequence?: number; limit?: number }
  ) => Promise<IpcResponse<FactOccurrence[]>>
  getSummary: (serviceRunId: string) => Promise<IpcResponse<FactExtractionSummary | null>>
  listOverrides: (serviceRunId: string) => Promise<IpcResponse<FactOverride[]>>
  listConflicts: (factVersionId: string) => Promise<IpcResponse<FactConflict[]>>
  appendOverride: (input: AppendFactOverrideInput) => Promise<IpcResponse<FactOverride>>
  regenerate: (serviceRunId: string) => Promise<IpcResponse<BuildFactsResult>>
  cancel: (serviceRunId: string) => Promise<IpcResponse<{ cancelled: boolean }>>
}

export interface VersaiServiceNotesApi {
  getCurrent: (serviceRunId: string) => Promise<IpcResponse<NoteVersion | null>>
  getAccepted: (serviceRunId: string) => Promise<IpcResponse<NoteVersion | null>>
  accept: (serviceRunId: string) => Promise<IpcResponse<NoteVersion>>
  appendOverride: (input: AppendNoteOverrideInput) => Promise<IpcResponse<NoteOverride>>
  regenerateSection: (
    serviceRunId: string,
    sectionIds: string[]
  ) => Promise<IpcResponse<BuildNotesResult>>
  revert: (serviceRunId: string, version: number) => Promise<IpcResponse<NoteVersion>>
  exportMarkdown: (serviceRunId: string) => Promise<IpcResponse<string>>
  exportJson: (serviceRunId: string) => Promise<IpcResponse<string>>
  cancel: (serviceRunId: string) => Promise<IpcResponse<{ cancelled: boolean }>>
  generateSlmReview?: (
    serviceRunId: string,
    options?: { highlights?: string[] }
  ) => Promise<
    IpcResponse<{
      modelId: string
      review: import('../serviceReview/slmReview').SlmServiceReviewOutput
      summaryMarkdown: string
      studyGuideMarkdown: string
      chaptersText: string | null
      chaptersError: string | null
      noteVersionId: string
    }>
  >
}

/** Post-service diarization outcome returned by regenerate (VRS-276). */
export interface VersaiDiarizationRunOutcome {
  status: 'ok' | 'skipped' | 'failed' | 'cancelled'
  reason?: string
  run?: DiarizationRun
  summary?: DiarizationRunSummary
}

export interface SpeakerPackStatus {
  bytes: number
  progress: number | null
  installed: boolean
}

export interface VoiceSplitPreview {
  previewId: string
  groups: { count: number; startSeconds: number; endSeconds: number }[]
  excludedCount: number
}

export interface VoiceSplitRequest {
  requestId: string
  serviceRunId: string
  diarizationRunId: string
  clusterId: string
}

export interface VersaiSpeakerDiarizationApi {
  previewVoiceSplit(input: VoiceSplitRequest): Promise<IpcResponse<VoiceSplitPreview>>
  applyVoiceSplit(input: { previewId: string }): Promise<IpcResponse<boolean>>
  cancelVoiceSplit(input: { requestId: string }): Promise<IpcResponse<boolean>>
  getPackStatus: () => Promise<IpcResponse<SpeakerPackStatus>>
  installPack: () => Promise<IpcResponse<SpeakerPackStatus>>
  getCurrent: (serviceRunId: string) => Promise<IpcResponse<DiarizationRun | null>>
  getSummary: (serviceRunId: string) => Promise<IpcResponse<DiarizationRunSummary | null>>
  list: (serviceRunId: string) => Promise<IpcResponse<DiarizationRun[]>>
  listTurns: (
    diarizationRunId: string,
    options?: { limit?: number; offset?: number }
  ) => Promise<IpcResponse<SpeakerTurn[]>>
  listClusters: (diarizationRunId: string) => Promise<IpcResponse<SpeakerCluster[]>>
  regenerate: (serviceRunId: string) => Promise<IpcResponse<VersaiDiarizationRunOutcome>>
  cancel: (serviceRunId: string) => Promise<IpcResponse<{ cancelled: boolean }>>
  delete: (
    serviceRunId: string
  ) => Promise<IpcResponse<{ runsDeleted: number; turnsDeleted: number; clustersDeleted: number }>>
  /** Reviewer split — reviewer-only; never mutates transcript segments. */
  splitTurn: (input: {
    turnId: string
    boundaryServiceUs: number
    firstHalfTranscriptSegmentIds?: string[]
    notes?: string | null
  }) => Promise<IpcResponse<{ originalTurnId: string; reviewerTurns: SpeakerTurn[] }>>
  mergeTurns: (input: {
    turnIds: string[]
    speakerClusterId?: string | null
    notes?: string | null
  }) => Promise<IpcResponse<SpeakerTurn>>
  relabelCluster: (input: {
    clusterId: string
    label: string
  }) => Promise<IpcResponse<SpeakerCluster>>
  correctBoundary: (input: {
    turnId: string
    startServiceUs?: number
    endServiceUs?: number
    gapAfterUs?: number | null
  }) => Promise<IpcResponse<SpeakerTurn>>
  assignTurnCluster: (input: {
    turnId: string
    speakerClusterId: string | null
    notes?: string | null
  }) => Promise<IpcResponse<SpeakerTurn>>
  mergeClusters?: (input: {
    sourceClusterId: string
    targetClusterId: string
  }) => Promise<IpcResponse<{ reassignedTurns: number }>>
  splitClusterFromTurn?: (input: {
    turnId: string
    scope?: 'same_cluster' | 'all_following'
  }) => Promise<IpcResponse<{ newCluster: SpeakerCluster; reassignedTurns: number }>>
  /** `null` when no retained recording is available for playback. */
  getPlaybackUri: (serviceRunId: string) => Promise<IpcResponse<{ uri: string | null }>>
}

export interface VersaiSpeakerReviewBundle {
  diarizationRun: DiarizationRun | null
  diarizationSummary: DiarizationRunSummary | null
  clusters: SpeakerCluster[]
  turns: SpeakerTurn[]
  participants: ServiceParticipant[]
  assignments: SpeakerAssignment[]
  suggestions: SpeakerSuggestion[]
  persons: Person[]
  playbackUri: string | null
  recordingOriginUs?: number | null
  recordingSampleRate?: number | null
  clockMappingSegments?: ClockMappingSegment[]
}

export interface VersaiCreatePersonInput {
  displayName: string
  role?: PersonRole
  pronounsHint?: string | null
  notes?: string | null
}

export interface VersaiUpdatePersonInput {
  displayName?: string
  role?: PersonRole
  pronounsHint?: string | null
  notes?: string | null
}

export interface VersaiCreateParticipantInput {
  serviceRunId: string
  kind: ParticipantKind
  personId?: string | null
  displayLabel: string
}

export interface VersaiAppendAssignmentInput {
  serviceRunId: string
  diarizationRunId: string
  serviceParticipantId: string
  scope: 'CLUSTER' | 'TURN'
  speakerClusterId?: string | null
  speakerTurnId?: string | null
  reviewerNoteExcerpt?: string | null
}

export interface VersaiCorrectAssignmentInput {
  supersedesAssignmentId: string
  serviceParticipantId?: string
  reviewerNoteExcerpt?: string | null
}

export interface VersaiAcceptSuggestionInput {
  suggestionId: string
  serviceParticipantId: string
  reviewerNoteExcerpt?: string | null
}

export interface VersaiBulkAcceptSuggestionsInput {
  /** Suggestion → participant map. Reviewer must explicitly pick per suggestion. */
  entries: Array<{
    suggestionId: string
    serviceParticipantId: string
    reviewerNoteExcerpt?: string | null
  }>
}

export interface VersaiGrantConsentInput {
  personId: string
  purpose: EnrollmentPurpose
  profileVersion: string
  expiresAt?: string | null
}

export interface VersaiSpeakerIdentityApi {
  changeDirectoryPerson(
    input: import('../speakerIdentity/directory').DirectoryChange
  ): Promise<IpcResponse<Person>>
  reviewClusterIdentity(input: ReviewClusterIdentityInput): Promise<IpcResponse<SpeakerAssignment>>
  getReviewBundle: (serviceRunId: string) => Promise<IpcResponse<VersaiSpeakerReviewBundle | null>>

  /* -------- Person -------- */
  listPersons: (options?: {
    includeTombstoned?: boolean
    includeDeleted?: boolean
  }) => Promise<IpcResponse<Person[]>>
  createPerson: (input: VersaiCreatePersonInput) => Promise<IpcResponse<Person>>
  updatePerson: (id: string, input: VersaiUpdatePersonInput) => Promise<IpcResponse<Person>>
  tombstonePerson: (id: string, reason?: string) => Promise<IpcResponse<Person>>
  hardDeletePerson: (id: string) => Promise<IpcResponse<Person>>

  /* -------- Participant -------- */
  listParticipants: (serviceRunId: string) => Promise<IpcResponse<ServiceParticipant[]>>
  createParticipant: (
    input: VersaiCreateParticipantInput
  ) => Promise<IpcResponse<ServiceParticipant>>
  linkParticipantToPerson: (
    participantId: string,
    personId: string | null
  ) => Promise<IpcResponse<ServiceParticipant>>

  /* -------- Assignment -------- */
  listAssignments: (serviceRunId: string) => Promise<IpcResponse<SpeakerAssignment[]>>
  appendAssignment: (input: VersaiAppendAssignmentInput) => Promise<IpcResponse<SpeakerAssignment>>
  correctAssignment: (
    input: VersaiCorrectAssignmentInput
  ) => Promise<IpcResponse<SpeakerAssignment>>

  /* -------- Suggestion -------- */
  listSuggestions: (
    serviceRunId: string,
    options?: { status?: SuggestionStatus }
  ) => Promise<IpcResponse<SpeakerSuggestion[]>>
  acceptSuggestion: (
    input: VersaiAcceptSuggestionInput
  ) => Promise<IpcResponse<{ suggestion: SpeakerSuggestion; assignment: SpeakerAssignment }>>
  rejectSuggestion: (
    suggestionId: string,
    reason: SuggestionRejectReason
  ) => Promise<IpcResponse<SpeakerSuggestion>>
  bulkAcceptSuggestions: (
    input: VersaiBulkAcceptSuggestionsInput
  ) => Promise<IpcResponse<Array<{ suggestion: SpeakerSuggestion; assignment: SpeakerAssignment }>>>

  /* -------- Consent -------- */
  listConsents: (personId: string) => Promise<IpcResponse<VoiceEnrollmentConsent[]>>
  grantConsent: (input: VersaiGrantConsentInput) => Promise<IpcResponse<VoiceEnrollmentConsent>>
  revokeConsent: (consentId: string) => Promise<IpcResponse<VoiceEnrollmentConsent>>
}

export interface VersaiServiceArchiveEnqueueInput {
  serviceRunId: string
  sourceKey: 'transcript' | 'topics' | 'facts' | 'notes' | 'plans' | 'timelines'
  sourceHash?: string
  deletionGeneration?: number
}

export interface VersaiServiceArchiveJob {
  id: string
  serviceRunId: string
  sourceKey: string
  deletionGeneration: number
  status: string
  sourceHash: string
  checkpoint: {
    phase: string
    processedSourceRecordIds: string[]
    chunkCount: number
    lastError?: string | null
  }
  errorMessage: string | null
  generationId: string | null
  createdAt: string
  updatedAt: string
  startedAt: string | null
  completedAt: string | null
}

export interface VersaiServiceArchiveSearchInput extends ArchiveSearchQuery {
  /** Optional caller-supplied id for use with {@link VersaiServiceArchiveApi.cancelSearch}. */
  requestId?: string
}

export interface VersaiServiceArchiveListInput {
  /**
   * Include archives whose lifecycle is `DELETED`. Default is false so operators
   * see only actionable rows.
   */
  includeDeleted?: boolean
}

export interface VersaiServiceArchiveServiceDetail {
  archive: ArchivedService
  summary: ArchivedServiceSummary
}

export interface VersaiServiceArchiveApi {
  contextMatches: (
    query: string,
    filters?: import('../serviceArchive/contextMatches').ArchiveContextFilters
  ) => Promise<IpcResponse<import('../serviceArchive/contextMatches').ArchiveContextMatch[]>>
  rename: (id: string, title: string) => Promise<IpcResponse<boolean>>
  updateMetadata?: (input: {
    serviceRunId: string
    title?: string
    series?: string | null
    serviceType?: string | null
    tags?: string[]
    trim?: { startMs: number | null; endMs: number | null }
  }) => Promise<IpcResponse<{ updated: boolean }>>
  printGuide: (input: {
    serviceRunId: string
    text: string
  }) => Promise<IpcResponse<{ pdf: Uint8Array }>>
  listLearnedPatterns?: (options?: {
    includeHistorical?: boolean
    includeDismissed?: boolean
  }) => Promise<IpcResponse<import('../serviceReview/learnedPatterns').LearnedPatternRecord[]>>
  overrideLearnedPattern?: (
    patternId: string,
    overrideValue: string | null
  ) => Promise<IpcResponse<{ updated: boolean }>>
  dismissLearnedPattern?: (patternId: string) => Promise<IpcResponse<{ dismissed: boolean }>>
  evaluateLivePatternHint?: (input: {
    activeSpeakerPersonId: string | null
    speakerVerified: boolean
    installedTranslationIds: string[]
  }) => Promise<IpcResponse<import('../serviceReview/learnedPatterns').LivePatternHint | null>>
  enqueue: (
    input: VersaiServiceArchiveEnqueueInput
  ) => Promise<IpcResponse<VersaiServiceArchiveJob>>
  getStatus: (jobId: string) => Promise<IpcResponse<VersaiServiceArchiveJob | null>>
  listStatus: () => Promise<IpcResponse<VersaiServiceArchiveJob[]>>
  cancel: (
    jobId: string
  ) => Promise<IpcResponse<{ cancelled: boolean; job: VersaiServiceArchiveJob | null }>>
  reconcile: () => Promise<
    IpcResponse<{
      orphanChunksDeleted: number
      orphanFtsDeleted: number
      jobsReset: number
    }>
  >
  search: (input: VersaiServiceArchiveSearchInput) => Promise<IpcResponse<ArchiveSearchResult>>
  cancelSearch: (requestId: string) => Promise<IpcResponse<{ cancelled: boolean }>>
  /**
   * Bounded catalogue projection for the Archive workspace browse list (VRS-271).
   * Read-only — never mutates Preview / Live / presentation state.
   */
  listServices: (
    options?: VersaiServiceArchiveListInput
  ) => Promise<IpcResponse<ArchivedServiceSummary[]>>
  /**
   * Detail projection for a single archived service. `null` when the archive row
   * is gone so deep links can surface an honest empty state.
   */
  getService: (
    serviceRunId: string
  ) => Promise<IpcResponse<VersaiServiceArchiveServiceDetail | null>>

  /* -------------------- Saved queries (VRS-272) -------------------- */
  listSavedQueries: () => Promise<IpcResponse<SavedArchiveQuery[]>>
  getSavedQuery: (id: string) => Promise<IpcResponse<SavedArchiveQuery | null>>
  createSavedQuery: (input: SaveArchiveQueryInput) => Promise<IpcResponse<SavedArchiveQuery>>
  updateSavedQuery: (input: UpdateArchiveQueryInput) => Promise<IpcResponse<SavedArchiveQuery>>
  deleteSavedQuery: (id: string) => Promise<IpcResponse<{ deleted: boolean }>>
  reopenSavedQuery: (
    id: string
  ) => Promise<IpcResponse<SavedArchiveQueryReopenResult & { savedQueryId: string }>>

  /* -------------------- Collections (VRS-272) -------------------- */
  listCollections: () => Promise<IpcResponse<ArchiveCollection[]>>
  getCollection: (
    id: string
  ) => Promise<
    IpcResponse<{ collection: ArchiveCollection | null; items: ArchiveCollectionItem[] }>
  >
  createCollection: (input: CreateCollectionInput) => Promise<IpcResponse<ArchiveCollection>>
  updateCollection: (input: UpdateCollectionInput) => Promise<IpcResponse<ArchiveCollection>>
  deleteCollection: (id: string) => Promise<IpcResponse<{ deleted: boolean }>>
  addCollectionItem: (
    input: AddCollectionItemInput
  ) => Promise<IpcResponse<AddCollectionItemOutcome>>
  updateCollectionItem: (
    input: UpdateCollectionItemInput
  ) => Promise<IpcResponse<ArchiveCollectionItem>>
  removeCollectionItem: (itemId: string) => Promise<IpcResponse<{ removed: boolean }>>
  reorderCollection: (
    input: ReorderCollectionInput
  ) => Promise<IpcResponse<ArchiveCollectionItem[]>>
  exportCollection: (input: {
    collectionId: string
    format: 'markdown' | 'json'
    scope: ExportScope
    savedQueryId?: string | null
  }) => Promise<
    IpcResponse<{
      filename: string
      mimeType: string
      contents: string
      missingRefCount: number
      privateTextRedacted: number
      manifest: CollectionExportManifest
    }>
  >

  /* -------------------- Maintenance (VRS-273) -------------------- */
  /** Read-only integrity audit. Never mutates archived_services / chunk rows. */
  audit: () => Promise<IpcResponse<ArchiveIntegrityReport>>
  /**
   * Run a maintenance operation (audit / reconcile / scoped rebuild / full
   * rebuild / compact). Resolves with the terminal status record.
   */
  maintain: (
    input: ArchiveMaintenanceRequest
  ) => Promise<IpcResponse<ArchiveMaintenanceStatusRecord>>
  /** Fetch a single request status; when `requestId` is omitted, list all. */
  getMaintenanceStatus: (
    requestId?: string
  ) => Promise<
    IpcResponse<ArchiveMaintenanceStatusRecord | ArchiveMaintenanceStatusRecord[] | null>
  >
  cancelMaintenance: (
    requestId: string
  ) => Promise<IpcResponse<{ cancelled: boolean; record: ArchiveMaintenanceStatusRecord | null }>>
}

export interface VersaiLyricTrackingApi {
  getSnapshot: () => Promise<IpcResponse<LyricTrackingSessionSnapshot>>
  bindLiveSong: (
    context: LyricTrackingLiveSongContext
  ) => Promise<IpcResponse<LyricTrackingSessionSnapshot>>
  unbindLiveSong: (reason?: string) => Promise<IpcResponse<LyricTrackingSessionSnapshot>>
  manualAnchor: (input: {
    slideId: string
    sourceRevision?: string
    occurrenceId?: string
    lineId?: string
  }) => Promise<IpcResponse<LyricTrackingSessionSnapshot>>
  getDiagnostics: (options?: {
    includeRawText?: boolean
  }) => Promise<IpcResponse<LyricDiagnosticsSnapshot>>
  recordOperatorCue: (input: { slideId: string }) => Promise<IpcResponse<void>>
  onSnapshot: (callback: (snapshot: LyricTrackingSessionSnapshot) => void) => () => void
}

export interface VersaiServiceClockApi {
  getSnapshot: () => Promise<IpcResponse<ServiceClockSnapshot>>
  listMappings: (runId: string) => Promise<IpcResponse<ClockMappingSegment[]>>
  appendMapping: (input: ClockMappingSegmentInput) => Promise<IpcResponse<ClockMappingSegment>>
  closeMapping: (
    segmentId: string,
    observationEndUs: number,
    closedAt?: Date | string | number
  ) => Promise<IpcResponse<ClockMappingSegment>>
}

export interface VersaiRecordingApi {
  start: (input: StartServiceRecordingInput) => Promise<IpcResponse<ServiceRecordingStatus>>
  stop: () => Promise<IpcResponse<ServiceRecordingMetadata>>
  status: () => Promise<IpcResponse<ServiceRecordingStatus>>
  list: () => Promise<IpcResponse<ServiceRecordingListItem[]>>
  wipe: () => Promise<IpcResponse<RecordingWipeResult>>
  prune: () => Promise<IpcResponse<RecordingRetentionResult>>
  addMappingSegment: (segmentId: string) => Promise<IpcResponse<ServiceRecordingStatus>>
  recordDiscontinuity: (reason: string) => Promise<IpcResponse<ServiceRecordingStatus>>
  /** Fire-and-forget interleaved Float32 (preferred) or Int16 PCM frames. */
  pushFrame: (interleaved: Float32Array | Int16Array) => void
  transcribe?: (
    serviceRunId: string,
    options?: { force?: boolean }
  ) => Promise<IpcResponse<import('../serviceRecording').TranscribeRecordingResult>>
  cancelTranscribe?: (serviceRunId: string) => Promise<IpcResponse<boolean>>
  onTranscribeProgress?: (
    callback: (progress: import('../serviceRecording').TranscribeRecordingProgress) => void
  ) => () => void
}

export interface VersaiProjectApi {
  checkFiles: (files: string[]) => Promise<IpcResponse<import('../servicePackage').FileCheck[]>>
  inspectPortable: (
    id: string,
    file: string
  ) => Promise<import('../servicePackage').ServiceManifest>
  openPortable: (id: string, songs: string[]) => Promise<ProjectData>
  cancelPortable: (id: string) => Promise<void>
  reviewExport: (id: string, plan: ProjectData) => Promise<import('../servicePackage').ExportReview>
  publishExport: (id: string, confirmed: boolean) => Promise<boolean>
  cancelExport: (id: string) => Promise<void>
  onExportProgress: (callback: (id: string, done: number, total: number) => void) => () => void
  duplicate: (plan: ProjectData, name: string, date: string) => Promise<IpcResponse<ProjectData>>
  checkpoint: (plan: ProjectData, name: string) => Promise<IpcResponse<RevisionInfo>>
  history: (plan: ProjectMetadata) => Promise<IpcResponse<RevisionInfo[]>>
  previewCheckpoint: (plan: ProjectMetadata, id: string) => Promise<IpcResponse<PlanRevision>>
  getDefaultDirectory: () => Promise<IpcResponse<string>>
  create: (
    name: string,
    path: string,
    initialItems?: ProjectItem[],
    initialSlidesData?: Record<string, ProjectSlide[]>
  ) => Promise<IpcResponse<ProjectData>>
  open: (path: string) => Promise<IpcResponse<ProjectData>>
  save: (
    metadata: ProjectMetadata | null,
    items: ProjectItem[],
    slidesData: Record<string, ProjectSlide[]>
  ) => Promise<IpcResponse<ProjectMetadata>>
  autosave: (snapshot: AutosaveSnapshot) => Promise<IpcResponse<AutosaveWriteResult>>
  probeAutosave: () => Promise<IpcResponse<AutosaveProbeResult>>
  discardAutosave: () => Promise<IpcResponse<void>>
}

export interface VersaiSongsApi {
  getAll: () => Promise<IpcResponse<SongWithTags[]>>
  getById: (
    id: string,
    options?: { versionId?: string | null }
  ) => Promise<IpcResponse<SongWithTags | null>>
  listVersions: (
    songId: string
  ) => Promise<IpcResponse<Array<{ id: string; createdAt: Date; label: string | null }>>>
  getStructure: (
    songId: string,
    options?: { versionId?: string | null }
  ) => Promise<IpcResponse<import('../songModel/types').PersistedSongStructure | null>>
  saveContentVersion: (input: {
    songId: string
    title: string
    artist?: string | null
    composer?: string | null
    isFavorite?: boolean
    tags?: string[]
    structure: import('../songModel/types').PersistedSongStructure
    projectedLyrics: string | null
    projectedVerseArrangement: string | null
    createIfMissing?: boolean
  }) => Promise<IpcResponse<{ songId: string; versionId: string }>>
  search: (query: string, limit?: number) => Promise<IpcResponse<SongWithTags[]>>
  rebuildFts: () => Promise<IpcResponse<{ indexed: number }>>
  toggleFavorite: (id: string) => Promise<IpcResponse<void>>
  logRecentUsage: (id: string) => Promise<IpcResponse<void>>
  getRecent: (limit?: number) => Promise<IpcResponse<SongWithTags[]>>
  getMostUsed: (limit?: number) => Promise<IpcResponse<SongWithTags[]>>
  getSuggestedStarters: (limit?: number) => Promise<IpcResponse<string[]>>
  create: (
    songData: {
      id: string
      title: string
      artist?: string | null
      composer?: string | null
      lyrics?: string | null
      verseArrangement?: string | null
      isFavorite?: boolean
      createdAt: Date
      updatedAt: Date
    },
    tagNames: string[]
  ) => Promise<IpcResponse<void>>
  update: (
    id: string,
    songData: Partial<{
      title: string
      artist: string | null
      composer: string | null
      lyrics: string | null
      verseArrangement: string | null
      isFavorite: boolean
      updatedAt: Date
    }>,
    tagNames?: string[]
  ) => Promise<IpcResponse<void>>
  delete: (id: string) => Promise<IpcResponse<void>>
  scanAnomalies: (input: {
    songId: string
    structure: import('../songModel/types').PersistedSongStructure
  }) => Promise<IpcResponse<import('../songModel/anomalyReviewTypes').AnomalyReviewScanResult>>
  recordAnomalyReview: (input: {
    songId: string
    songVersionId: string
    findingKey: string
    sourceHash: string
    decision: 'dismissed' | 'intentional'
  }) => Promise<IpcResponse<import('../songModel/anomalyReviewTypes').AnomalyReviewDecisionRecord>>
  scanTaxonomySuggestions: (input: {
    songId: string
    structure: import('../songModel/types').PersistedSongStructure
    existingTags: string[]
  }) => Promise<IpcResponse<import('../songModel/taxonomyReviewTypes').TaxonomyReviewScanResult>>
  recordTaxonomyReview: (input: {
    songId: string
    songVersionId: string
    findingKey: string
    sourceHash: string
    decision: 'dismissed' | 'accepted'
  }) => Promise<
    IpcResponse<import('../songModel/taxonomyReviewTypes').TaxonomyReviewDecisionRecord>
  >
}

export interface VersaiAppApi {
  signalReady: () => void
  onMenuAction: (callback: (action: string) => void) => () => void
  checkForUpdates: () => Promise<IpcResponse<UpdateStatus>>
  downloadUpdate: () => Promise<IpcResponse<void>>
  installUpdate: () => Promise<IpcResponse<void>>
  exportBackup: () => Promise<IpcResponse<void>>
  writeClipboardText?: (text: string) => Promise<IpcResponse<{ ok: true }>>
  importBackup: () => Promise<IpcResponse<void>>
  /** HTTPS + allowlisted provider manage URLs only (VRS-189). */
  openExternal: (url: string) => Promise<IpcResponse<{ href: string }>>
}

export interface VersaiDiagnosticsApi {
  log: (payload: {
    level: LogLevel
    area: LogArea
    message: string
    meta?: Record<string, unknown>
  }) => Promise<IpcResponse<void>>
  openLogs: () => Promise<IpcResponse<string>>
  export: () => Promise<IpcResponse<{ filePath: string }>>
  status: () => Promise<IpcResponse<DiagnosticStatus>>
  memory: () => Promise<
    IpcResponse<{
      rss: number
      heapTotal: number
      heapUsed: number
      external: number
      arrayBuffers: number
    }>
  >
}

export interface VersaiWorkspacePopoutApi {
  getPopoutUrl: () => Promise<IpcResponse<string>>
  setPendingBounds: (entries: WorkspacePopoutPersistedMeta[]) => Promise<IpcResponse<void>>
  list: () => Promise<
    IpcResponse<Array<{ groupId: string; displayId: number; bounds: WorkspacePopoutBounds }>>
  >
  broadcastTheme: (
    theme: import('../operatorAppearance').OperatorTheme
  ) => Promise<IpcResponse<void>>
  relocateAll: () => Promise<IpcResponse<void>>
  closeAll: (options?: { redock?: boolean }) => Promise<IpcResponse<void>>
  onBoundsChanged: (
    callback: (
      entries: Array<{
        groupId: string
        displayId: number
        bounds: WorkspacePopoutBounds
        relativeBounds: WorkspacePopoutRelativeBounds
      }>
    ) => void
  ) => () => void
  onRedockAll: (callback: () => void) => () => void
  onThemeSync: (
    callback: (theme: import('../operatorAppearance').OperatorTheme) => void
  ) => () => void
}

export interface VersaiWindowApi {
  onExitRequested: (callback: (id: number) => void) => () => void
  resolveExit: (id: number, allow: boolean) => void
  standby?: (hold?: boolean) => Promise<boolean>
  minimize: () => Promise<IpcResponse<void>>
  maximize: () => Promise<IpcResponse<void>>
  close: () => Promise<IpcResponse<void>>
  isMaximized: () => Promise<IpcResponse<boolean>>
  onStateChange: (callback: (isMaximized: boolean) => void) => () => void
  onOutputWindowReady?: (
    callback: (info: { role: 'audience' | 'stage' | 'stream'; routeId?: string }) => void
  ) => () => void
  getOpenOutputWindows?: () => Promise<
    IpcResponse<{ audience: boolean; stage: boolean; stream: boolean }>
  >
  onOutputWindowsChanged?: (
    callback: (state: { audience: boolean; stage: boolean; stream: boolean }) => void
  ) => () => void
}

export interface VersaiAudienceApi {
  sendSyncPayload: (payload: AudiencePayload) => void
  onSyncPayload: (callback: (payload: AudiencePayload) => void) => () => void
  openWindow: (displayId?: number, options?: { fullscreen?: boolean }) => Promise<void>
  closeWindow: () => Promise<void>
}

export interface VersaiStageApi {
  sendSyncPayload: (payload: StagePayload) => void
  sendRouteSyncPayload: (routeId: string, payload: StagePayload) => void
  onSyncPayload: (callback: (payload: StagePayload) => void) => () => void
  openWindow: (displayId?: number) => Promise<IpcResponse<{ routeId: string }>>
  openRouteWindow: (
    routeId: string,
    displayId?: number
  ) => Promise<IpcResponse<{ routeId: string }>>
  closeWindow: () => Promise<void>
  closeRouteWindow: (routeId: string) => Promise<void>
}

export interface VersaiStageRuntimeApi {
  getSnapshot: () => Promise<IpcResponse<import('../stageRuntime').StageRuntimeSnapshot>>
  applyCountdown: (
    command: import('../stageTimers').StageCountdownCommand
  ) => Promise<IpcResponse<import('../stageRuntime').StageRuntimeSnapshot>>
  applyMessage: (
    command: import('../stageMessages').StageMessageCommand
  ) => Promise<IpcResponse<import('../stageRuntime').StageRuntimeSnapshot>>
  onChanged: (
    callback: (snapshot: import('../stageRuntime').StageRuntimeSnapshot) => void
  ) => () => void
}

export interface VersaiNdiApi {
  getStatus: () => Promise<IpcResponse<import('../ndi').NdiRuntimeStatus>>
  applySettings: (
    settings: import('../ndi').NdiOutputSettings | Partial<import('../ndi').NdiOutputSettings>
  ) => Promise<IpcResponse<import('../ndi').NdiRuntimeStatus>>
  start: () => Promise<IpcResponse<import('../ndi').NdiRuntimeStatus>>
  stop: () => Promise<IpcResponse<import('../ndi').NdiRuntimeStatus>>
  onChanged: (callback: (status: import('../ndi').NdiRuntimeStatus) => void) => () => void
  onStreamWindowReady: (callback: () => void) => () => void
}

export interface VersaiEntitlementsApi {
  getSnapshot: () => Promise<IpcResponse<import('../entitlements').PublicEntitlementSnapshot>>
  refresh: () => Promise<IpcResponse<import('../entitlements').PublicEntitlementSnapshot>>
  setContext: (
    context: import('../entitlements').EntitlementSubjectContext
  ) => Promise<IpcResponse<import('../entitlements').PublicEntitlementSnapshot>>
  selectProvider: (
    kind: import('../entitlements').EntitlementProviderKind
  ) => Promise<IpcResponse<import('../entitlements').PublicEntitlementSnapshot>>
  setFixtureScenario: (
    scenario: import('../entitlements').FixtureEntitlementScenario
  ) => Promise<IpcResponse<import('../entitlements').PublicEntitlementSnapshot>>
  getProviderKind: () => Promise<IpcResponse<import('../entitlements').EntitlementProviderKind>>
  /** True only in unpackaged builds — fixture QA UI must gate on this. */
  fixturesAllowed: () => Promise<IpcResponse<boolean>>
  getRunDeferredChange: () => Promise<
    IpcResponse<import('../capabilities/runSnapshot').RunCapabilityDeferredChange | null>
  >
  onChanged: (
    callback: (snapshot: import('../entitlements').PublicEntitlementSnapshot) => void
  ) => () => void
  onRunDeferredChanged: (
    callback: (
      change: import('../capabilities/runSnapshot').RunCapabilityDeferredChange | null
    ) => void
  ) => () => void
}

export interface VersaiBibleApi {
  install: (
    taskId: string
  ) => Promise<IpcResponse<{ taskId: string; translationId: string; name: string }>>
  getInstalled: () => Promise<
    IpcResponse<
      {
        id: string
        name: string
        language: string
        createdAt: Date
        updatedAt: Date
      }[]
    >
  >
  uninstall: (translationId: string) => Promise<IpcResponse<void>>
  getBooks: (translationId: string) => Promise<IpcResponse<ScriptureBookInfo[]>>
  getChaptersCount: (translationId: string, bookNumber: number) => Promise<IpcResponse<number>>
  getVersesCount: (
    translationId: string,
    bookNumber: number,
    chapter: number
  ) => Promise<IpcResponse<number>>
  getVersesByRange: (
    translationId: string,
    bookNumber: number,
    chapter: number,
    start?: number | null,
    end?: number | null
  ) => Promise<IpcResponse<ScriptureVerseInfo[]>>
  getVersesByBook: (
    translationId: string,
    bookNumber: number
  ) => Promise<IpcResponse<ScriptureVerseInfo[]>>
  getVersesForSelection: (
    translationId: string,
    selection: ScriptureSelection
  ) => Promise<IpcResponse<ScriptureVerseInfo[]>>
  resolveSelectionVerses: (
    selection: ScriptureSelection,
    options?: { includeSecondary?: boolean }
  ) => Promise<IpcResponse<ScriptureSelectionVerses>>
  enrichSearchHitsWithSecondary: (
    primaryTranslationId: string,
    secondaryTranslationId: string,
    hits: ScriptureVerseInfo[]
  ) => Promise<IpcResponse<ScriptureSearchHit[]>>
  alignSecondaryForPrimaryVerses: (
    primaryVerses: ScriptureVerseInfo[],
    secondaryTranslationId: string,
    secondaryLabel: string
  ) => Promise<IpcResponse<import('../scriptureAlignment').AlignedSecondarySlide[]>>
  getVersesByCanonicalIds: (
    translationId: string,
    refs: CanonicalRef[]
  ) => Promise<IpcResponse<ScriptureVerseInfo[]>>
  search: (
    translationId: string,
    query: string,
    limit?: number
  ) => Promise<IpcResponse<ScriptureVerseInfo[]>>
  hydrateCanonicalRefs: (
    translationId: string,
    refs: Array<{
      canonicalVerseId: string
      spanEndVerseId: string
      score: number
      sources: Array<'reference' | 'lexical' | 'semantic'>
    }>
  ) => Promise<IpcResponse<HydratedCanonicalRef[]>>
  getFavorites: () => Promise<IpcResponse<FavoriteScriptureInfo[]>>
  addFavorite: (
    segments: ScriptureSelection['segments']
  ) => Promise<IpcResponse<FavoriteScriptureInfo>>
  deleteFavorite: (id: string) => Promise<IpcResponse<void>>
  parseReference: (
    input: string,
    languageTag?: string | null,
    mode?: 'typed' | 'spoken' | 'auto'
  ) => Promise<IpcResponse<ReferenceParseResult>>
  onInstallProgress: (
    callback: (data: {
      taskId: string
      translationId: string
      name: string
      progress: number
      status: string
      error?: string
    }) => void
  ) => () => void
}

export interface VersaiSlidesApi {
  getAll: () => Promise<IpcResponse<SlideInfo[]>>
  getById: (id: string) => Promise<IpcResponse<SlideInfo | null>>
  create: (slideData: SlideInfo) => Promise<IpcResponse<void>>
  update: (id: string, slideData: SlideUpdate) => Promise<IpcResponse<SlideInfo>>
  delete: (id: string) => Promise<IpcResponse<void>>
  clone: (id: string) => Promise<IpcResponse<SlideInfo>>
  toggleFavorite: (id: string) => Promise<IpcResponse<void>>
  logUsage: (id: string) => Promise<IpcResponse<void>>
  getRecentUsed: (limit?: number) => Promise<IpcResponse<SlideInfo[]>>
  getMostUsed: (limit?: number) => Promise<IpcResponse<SlideInfo[]>>
  getFavorites: (limit?: number) => Promise<IpcResponse<SlideInfo[]>>
  importPptx: (filePath?: string) => Promise<IpcResponse<SlideInfo>>
  /**
   * Import PowerPoint into the slides library.
   * When LibreOffice produced a PDF, `pendingPdfPath` is set and the renderer
   * must rasterize then call `completePptxFromPdfPages`.
   */
  importPowerPoint: () => Promise<
    IpcResponse<{
      deck?: SlideInfo
      title: string
      slides: ProjectSlide[]
      visualSource: 'powerpoint' | 'libreoffice' | 'pptx-glimpse' | 'text-only'
      pendingPdfPath?: string
    }>
  >
  /** Persist library deck after LibreOffice PDF was rasterized in the renderer. */
  completePptxFromPdfPages: (
    title: string,
    pages: { text: string; dataUrl: string }[],
    visualSource?: 'libreoffice'
  ) => Promise<IpcResponse<SlideInfo>>
  importOdp: () => Promise<IpcResponse<SlideInfo>>
  saveImportedPdf: (
    title: string,
    pages: { text: string; dataUrl: string }[]
  ) => Promise<IpcResponse<SlideInfo>>
  /** Parse presentation file into slides for temporary Agenda use (not library). */
  parseForAgenda: (filePath: string) => Promise<
    IpcResponse<{
      title: string
      slides: ProjectSlide[]
      importType: string
      visualSource?: 'powerpoint' | 'libreoffice' | 'pptx-glimpse' | 'text-only'
      pendingPdfPath?: string
    }>
  >
  materializePdfForAgenda: (
    title: string,
    pages: { text: string; dataUrl: string }[],
    options?: { importType?: string; visualSource?: string }
  ) => Promise<
    IpcResponse<{
      title: string
      slides: ProjectSlide[]
      importType: string
      visualSource?: string
    }>
  >
}

export interface VersaiMediaApi {
  getCategoryContents: (
    mediaType: 'image' | 'video' | 'audio' | 'background',
    folderId: string | null
  ) => Promise<IpcResponse<{ folders: MediaFolder[]; items: MediaInfo[] }>>
  createFolder: (
    name: string,
    mediaType: 'image' | 'video' | 'audio' | 'background',
    parentId: string | null
  ) => Promise<IpcResponse<MediaFolder>>
  deleteFolder: (id: string) => Promise<IpcResponse<void>>
  renameFolder: (id: string, name: string) => Promise<IpcResponse<void>>
  importFiles: (
    mediaType: 'image' | 'video' | 'audio' | 'background',
    folderId: string | null
  ) => Promise<IpcResponse<MediaInfo[]>>
  importFromPaths: (
    filePaths: string[],
    mediaType?: 'image' | 'video' | 'audio' | 'background',
    folderId?: string | null
  ) => Promise<IpcResponse<MediaInfo[]>>
  deleteItem: (id: string) => Promise<IpcResponse<void>>
  renameItem: (id: string, title: string) => Promise<IpcResponse<void>>
  getRecent: (limit: number) => Promise<IpcResponse<MediaInfo[]>>
  search: (query: string, limit?: number) => Promise<IpcResponse<MediaInfo[]>>
  toggleFavorite: (id: string) => Promise<IpcResponse<void>>
  logUsage: (id: string) => Promise<IpcResponse<void>>
  getRecentUsed: (limit?: number) => Promise<IpcResponse<MediaInfo[]>>
  getMostUsed: (limit?: number) => Promise<IpcResponse<MediaInfo[]>>
  getFavorites: (limit?: number) => Promise<IpcResponse<MediaInfo[]>>
  reprocessMetadata: (id: string) => Promise<IpcResponse<MediaInfo>>
  reprocessMissingThumbnails: () => Promise<IpcResponse<{ reprocessedCount: number }>>
  updateOptions: (
    id: string,
    loop: boolean,
    preload: 'auto' | 'metadata' | 'none'
  ) => Promise<IpcResponse<void>>
  /** Persist operator channel label/role edits (VRS-180). */
  updateAudioTopology: (id: string, topologyJson: string) => Promise<IpcResponse<MediaInfo>>
  updateAudioChannel: (
    id: string,
    channelId: string,
    patch: { name?: string; role?: string }
  ) => Promise<IpcResponse<MediaInfo>>
  removeDuplicate: (id: string, file: string, original: string) => Promise<IpcResponse<void>>
  inspectLibrary: () => Promise<IpcResponse<import('../libraryReview').AssetReview[]>>
  checkMissing: () => Promise<IpcResponse<{ missingIds: string[] }>>
  relinkItem: (id: string, newPath: string) => Promise<IpcResponse<MediaInfo>>
  autoRelinkFolder: (folderPath?: string) => Promise<
    IpcResponse<{
      relinkedCount: number
      relinkedItems?: Array<{ id: string; oldPath: string; newPath: string }>
    }>
  >
  onImportProgress: (
    callback: (data: {
      current: number
      total: number
      fileName: string
      phase: string
      progress: number
    }) => void
  ) => () => void
}

export interface VersaiRetrievalApi {
  getChunkGenerationStatus: () => Promise<IpcResponse<PivotChunkGenerationStatus>>
  startChunkGeneration: (types: string[]) => Promise<IpcResponse<PivotChunkGenerationStatus>>
  onChunkGenerationProgress: (
    callback: (payload: ChunkGenerationProgressEvent) => void
  ) => () => void
  listModels: () => Promise<IpcResponse<RetrievalModelSnapshot>>
  getModelStatus: () => Promise<IpcResponse<RetrievalModelSnapshot>>
  installModel: (modelId: string) => Promise<IpcResponse<RetrievalModelSnapshot>>
  activateModel: (modelId: string) => Promise<IpcResponse<RetrievalModelSnapshot>>
  removeModel?: (modelId: string) => Promise<IpcResponse<RetrievalModelSnapshot>>
  setDesiredTier: (tier: EmbeddingModelTier) => Promise<IpcResponse<RetrievalModelSnapshot>>
  onModelInstallProgress: (callback: (payload: ModelInstallProgressEvent) => void) => () => void
  search: (
    query: string,
    options?: {
      searchTranslationIds?: string[]
      translationIds?: string[]
      displayTranslationId?: string | null
      languageTag?: string | null
      surface?: 'manual' | 'live'
      limit?: number
      semanticK?: number
      nearbyVerse?: string
      includeFusionDebug?: boolean
    }
  ) => Promise<IpcResponse<RetrievalSearchResult>>
}

export interface VersaiStructuredGenerationApi {
  run: (payload: {
    taskId: string
    input: {
      document: {
        hash?: string
        atoms: Array<{ id: string; text: string }>
      }
      allowedTaxonomyIds?: string[]
      glossary?: string
      ambiguousCandidates?: Array<{
        code: string
        sourceSpanIds: string[]
        hint: string
      }>
    }
    priority?: 'background' | 'interactive' | 'live-advisory'
  }) => Promise<IpcResponse<StructuredGenerationRunResult>>
  cancel: (runId: string) => Promise<IpcResponse<{ cancelled: boolean }>>
  getStatus: () => Promise<IpcResponse<StructuredGenerationEngineStatus>>
  listModels: () => Promise<IpcResponse<StructuredGenerationModelSnapshot>>
  installModel: (modelId: string) => Promise<IpcResponse<StructuredGenerationModelSnapshot>>
  activateModel: (modelId: string) => Promise<IpcResponse<StructuredGenerationModelSnapshot>>
  removeModel: (modelId: string) => Promise<IpcResponse<StructuredGenerationModelSnapshot>>
  onInstallProgress: (
    callback: (payload: {
      modelId: string
      phase: import('../structuredGeneration/ipcTypes').StructuredGenerationInstallPhase
      progress: number
      error?: string
    }) => void
  ) => () => void
}

export interface VersaiOperatorBusApi {
  syncState: (
    patch: Partial<import('../productionControl').ProductionStateSnapshot>
  ) => Promise<IpcResponse<void>>
  onDispatch: (
    callback: (payload: {
      requestId: string
      request: import('../productionControl').ProductionCommandRequest
    }) => void
  ) => () => void
  sendResult: (
    requestId: string,
    result: import('../productionControl').ProductionCommandResult
  ) => void
}

export interface VersaiAPI {
  help: {
    openManual: () => Promise<void>
    dictate: (id: string, samples: Float32Array) => Promise<string>
    cancel: (id: string) => Promise<void>
  }
  cancelRecordingLyrics: (id: string) => void
  openLyricVideo: (id: string, seconds: number) => Promise<void>
  searchLyricWeb: (
    title: string,
    artist: string
  ) => Promise<{ text: string; page: string; title: string } | null>
  recordingTools?: () => Promise<import('../recordingLink').RecordingTools>
  ytDlpStatus?: () => Promise<import('../recordingLink').YtDlpStatus>
  installYtDlp?: () => Promise<import('../recordingLink').YtDlpStatus>
  removeYtDlp?: () => Promise<import('../recordingLink').YtDlpStatus>
  searchOnlineLyrics: (
    title: string,
    artist: string,
    evidence?: string
  ) => Promise<import('../songModel/prepareLyrics').LyricSearchResult>
  recordingLyrics: (
    request:
      | {
          id: string
          method: 'captions' | 'ocr' | 'audio' | 'auto'
          language?: string
          captionTrack?: number
          mediaUrl?: string
          region?: 'full' | 'center' | 'lower'
          brightText?: boolean
        }
      | {
          id: string
          method: 'youtube' | 'youtube-screen' | 'youtube-audio'
          url: string
          language: string
          region?: 'full' | 'center' | 'lower'
          brightText?: boolean
        }
  ) => Promise<import('../songModel/prepareLyrics').RecordingLyrics | null>
  stream: VersaiStreamApi
  fs: VersaiFsApi
  display: VersaiDisplayApi
  settings: VersaiSettingsApi
  localControl: VersaiLocalControlApi
  midiControl: VersaiMidiControlApi
  lightingControl: VersaiLightingControlApi
  timecodeCues: VersaiTimecodeCuesApi
  automationWorkspace: VersaiAutomationWorkspaceApi
  audio: VersaiAudioApi
  transcription: VersaiTranscriptionApi
  serviceEvents: VersaiServiceEventsApi
  serviceTranscript: VersaiServiceTranscriptApi
  serviceTimeline: VersaiServiceTimelineApi
  servicePlanAlignment: VersaiServicePlanAlignmentApi
  serviceTopicDetection: VersaiServiceTopicDetectionApi
  serviceFacts: VersaiServiceFactsApi
  serviceNotes: VersaiServiceNotesApi
  speakerDiarization: VersaiSpeakerDiarizationApi
  speakerIdentity: VersaiSpeakerIdentityApi
  studio?: import('../studio').StudioApi
  serviceArchive: VersaiServiceArchiveApi
  lyricTracking: VersaiLyricTrackingApi
  serviceClock: VersaiServiceClockApi
  recording: VersaiRecordingApi
  project: VersaiProjectApi
  songs: VersaiSongsApi
  app: VersaiAppApi
  diagnostics: VersaiDiagnosticsApi
  window: VersaiWindowApi
  production?: {
    begin: (to: import('../production').Destination) => Promise<string | null>
    send: (session: string, layers: import('../production').Layers) => Promise<boolean>
    end: (session: string) => Promise<boolean>
    listen: (callback: (layers: import('../production').Layers) => void) => () => void
  }
  audience: VersaiAudienceApi
  stage: VersaiStageApi
  stageRuntime: VersaiStageRuntimeApi
  ndi: VersaiNdiApi
  entitlements: VersaiEntitlementsApi
  bible: VersaiBibleApi
  retrieval: VersaiRetrievalApi
  structuredGeneration: VersaiStructuredGenerationApi
  slides: VersaiSlidesApi
  media: VersaiMediaApi
  workspacePopout: VersaiWorkspacePopoutApi
  operatorBus?: VersaiOperatorBusApi
  speakerMemory?: {
    onSuggestion: (
      callback: (event: import('../liveSuggestions/types').SpeakerMemorySuggestionEvent) => void
    ) => () => void
  }
}
