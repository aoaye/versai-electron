import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { AudiencePayload, DisplayInfo, StagePayload, StreamPayload } from '../shared/types'
import type { TranscriptionHypothesis } from '../shared/transcription'
import type { StabilizedTranscriptSnapshot } from '../shared/transcriptStabilization'
import type { LyricTrackingSessionSnapshot } from '../shared/lyricTracking/coordinator'
import { VersaiAPI } from '../shared/types'

// Custom APIs for renderer
const api: VersaiAPI = {
  help: {
    openManual: () => ipcRenderer.invoke('help:manual'),
    dictate: (id, samples) => ipcRenderer.invoke('help:dictate', id, samples),
    cancel: (id) => ipcRenderer.invoke('help:cancel', id)
  },
  cancelRecordingLyrics: (id) => ipcRenderer.send('songs:cancelRecordingLyrics', id),
  openLyricVideo: (id, seconds) => ipcRenderer.invoke('songs:openLyricVideo', id, seconds),
  searchLyricWeb: (title, artist) => ipcRenderer.invoke('songs:searchLyricWeb', title, artist),
  recordingTools: () => ipcRenderer.invoke('songs:recordingTools'),
  ytDlpStatus: () => ipcRenderer.invoke('songs:ytDlpStatus'),
  installYtDlp: () => ipcRenderer.invoke('songs:installYtDlp'),
  removeYtDlp: () => ipcRenderer.invoke('songs:removeYtDlp'),
  searchOnlineLyrics: (title, artist, evidence) =>
    ipcRenderer.invoke('songs:searchOnlineLyrics', title, artist, evidence),
  recordingLyrics: (request) => ipcRenderer.invoke('songs:recordingLyrics', request),
  fs: {
    getPathForFile: (file: File) => webUtils.getPathForFile(file),
    selectDirectory: () => ipcRenderer.invoke('fs:selectDirectory'),
    selectFile: (filters) => ipcRenderer.invoke('fs:selectFile', filters),
    selectFiles: (filters) => ipcRenderer.invoke('fs:selectFiles', filters),
    selectSavePath: (options) => ipcRenderer.invoke('fs:selectSavePath', options),
    readFile: (path) => ipcRenderer.invoke('fs:readFile', path),
    writeFile: (path, content) => ipcRenderer.invoke('fs:writeFile', path, content),
    readFileBuffer: (path) => ipcRenderer.invoke('fs:readFileBuffer', path)
  },
  display: {
    getScreens: () => ipcRenderer.invoke('display:getScreens'),
    getPrimaryScreen: () => ipcRenderer.invoke('display:getPrimaryScreen'),
    onDisplaysChanged: (callback) => {
      const handler = (_event: unknown, displays: DisplayInfo[]): void => callback(displays)
      ipcRenderer.on('display:changed', handler)
      return () => {
        ipcRenderer.removeListener('display:changed', handler)
      }
    }
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (settings) => ipcRenderer.invoke('settings:update', settings)
  },
  localControl: {
    getStatus: () => ipcRenderer.invoke('localControl:getStatus'),
    getLanExposureInfo: () => ipcRenderer.invoke('localControl:getLanExposureInfo'),
    acknowledgeLanExposure: () => ipcRenderer.invoke('localControl:acknowledgeLanExposure'),
    enableLan: () => ipcRenderer.invoke('localControl:enableLan'),
    disableLan: () => ipcRenderer.invoke('localControl:disableLan'),
    startPairing: (input) => ipcRenderer.invoke('localControl:startPairing', input),
    cancelPairing: () => ipcRenderer.invoke('localControl:cancelPairing'),
    listClients: () => ipcRenderer.invoke('localControl:listClients'),
    revokeClient: (clientId) => ipcRenderer.invoke('localControl:revokeClient', clientId),
    revokeAll: () => ipcRenderer.invoke('localControl:revokeAll'),
    getAudit: (limit) => ipcRenderer.invoke('localControl:getAudit', limit)
  },
  midiControl: {
    getStatus: () => ipcRenderer.invoke('midiControl:getStatus'),
    syncPorts: (ports) => ipcRenderer.invoke('midiControl:syncPorts', ports),
    setEnabled: (enabled) => ipcRenderer.invoke('midiControl:setEnabled', enabled),
    startLearn: () => ipcRenderer.invoke('midiControl:startLearn'),
    cancelLearn: () => ipcRenderer.invoke('midiControl:cancelLearn'),
    confirmLearn: (input) => ipcRenderer.invoke('midiControl:confirmLearn', input),
    removeMapping: (mappingId) => ipcRenderer.invoke('midiControl:removeMapping', mappingId),
    attachDevice: (input) => ipcRenderer.invoke('midiControl:attachDevice', input),
    ingest: (input) => ipcRenderer.invoke('midiControl:ingest', input)
  },
  lightingControl: {
    getStatus: () => ipcRenderer.invoke('lightingControl:getStatus'),
    setEnabled: (enabled) => ipcRenderer.invoke('lightingControl:setEnabled', enabled),
    setArmed: (armed) => ipcRenderer.invoke('lightingControl:setArmed', armed),
    setFailSafe: (failSafe) => ipcRenderer.invoke('lightingControl:setFailSafe', failSafe),
    upsertEndpoint: (endpoint) => ipcRenderer.invoke('lightingControl:upsertEndpoint', endpoint),
    removeEndpoint: (endpointId) =>
      ipcRenderer.invoke('lightingControl:removeEndpoint', endpointId),
    upsertLook: (look) => ipcRenderer.invoke('lightingControl:upsertLook', look),
    removeLook: (lookId) => ipcRenderer.invoke('lightingControl:removeLook', lookId),
    previewLook: (lookId) => ipcRenderer.invoke('lightingControl:previewLook', lookId),
    startTest: (input) => ipcRenderer.invoke('lightingControl:startTest', input),
    stopTest: () => ipcRenderer.invoke('lightingControl:stopTest')
  },
  timecodeCues: {
    getStatus: () => ipcRenderer.invoke('timecodeCues:getStatus'),
    setEnabled: (enabled) => ipcRenderer.invoke('timecodeCues:setEnabled', enabled),
    armSequence: (input) => ipcRenderer.invoke('timecodeCues:armSequence', input),
    disarmSequence: (sequenceId) => ipcRenderer.invoke('timecodeCues:disarmSequence', sequenceId),
    upsertSequence: (sequence) => ipcRenderer.invoke('timecodeCues:upsertSequence', sequence),
    removeSequence: (sequenceId) => ipcRenderer.invoke('timecodeCues:removeSequence', sequenceId)
  },
  automationWorkspace: {
    getSnapshot: () => ipcRenderer.invoke('automationWorkspace:getSnapshot'),
    dryRunCommand: (request) => ipcRenderer.invoke('automationWorkspace:dryRunCommand', request),
    dryRunCueTick: (input) => ipcRenderer.invoke('automationWorkspace:dryRunCueTick', input),
    exportBundle: () => ipcRenderer.invoke('automationWorkspace:exportBundle'),
    previewImport: (raw) => ipcRenderer.invoke('automationWorkspace:previewImport', raw),
    applyImport: (input) => ipcRenderer.invoke('automationWorkspace:applyImport', input)
  },
  audio: {
    pushFrame: (pcm16, capturedEndMs) => ipcRenderer.send('audio:push-frame', pcm16, capturedEndMs),
    getStats: () => ipcRenderer.invoke('audio:get-stats'),
    getVadSnapshot: () => ipcRenderer.invoke('audio:get-vad-snapshot'),
    resetVadSession: () => ipcRenderer.invoke('audio:reset-vad-session'),
    setConsumerPaused: (paused) => ipcRenderer.invoke('audio:set-consumer-paused', paused)
  },
  transcription: {
    listPacks: () => ipcRenderer.invoke('transcription:list-packs'),
    installPack: (id) => ipcRenderer.invoke('transcription:install-pack', id),
    removePack: (id) => ipcRenderer.invoke('transcription:remove-pack', id),
    start: (config) => ipcRenderer.invoke('transcription:start', config),
    stop: () => ipcRenderer.invoke('transcription:stop'),
    getStatus: () => ipcRenderer.invoke('transcription:get-status'),
    onStatus: (callback) => {
      const handler = (_event: unknown, status: Parameters<typeof callback>[0]): void =>
        callback(status)
      ipcRenderer.on('transcription:status', handler)
      return () => ipcRenderer.removeListener('transcription:status', handler)
    },
    onHypothesis: (callback) => {
      const handler = (_event: unknown, hypothesis: TranscriptionHypothesis): void =>
        callback(hypothesis)
      ipcRenderer.on('transcription:hypothesis', handler)
      return () => {
        ipcRenderer.removeListener('transcription:hypothesis', handler)
      }
    },
    getStabilized: () => ipcRenderer.invoke('transcription:get-stabilized'),
    onStabilized: (callback) => {
      const handler = (_event: unknown, snapshot: StabilizedTranscriptSnapshot): void =>
        callback(snapshot)
      ipcRenderer.on('transcription:stabilized', handler)
      return () => {
        ipcRenderer.removeListener('transcription:stabilized', handler)
      }
    },
    updateContext: (layers) => ipcRenderer.invoke('transcription:update-context', layers),
    getContext: () => ipcRenderer.invoke('transcription:get-context')
  },
  speakerMemory: {
    onSuggestion: (callback) => {
      const handler = (
        _event: unknown,
        payload: import('../shared/liveSuggestions/types').SpeakerMemorySuggestionEvent
      ): void => callback(payload)
      ipcRenderer.on('speakerMemory:suggestion', handler)
      return () => {
        ipcRenderer.removeListener('speakerMemory:suggestion', handler)
      }
    }
  },
  serviceEvents: {
    startRun: (input) => ipcRenderer.invoke('serviceEvents:startRun', input),
    endRun: (runId, endedAt) => ipcRenderer.invoke('serviceEvents:endRun', runId, endedAt),
    discardRun: (runId) => ipcRenderer.invoke('serviceEvents:discardRun', runId),
    append: (runId, event) => ipcRenderer.invoke('serviceEvents:append', runId, event),
    appendBatch: (runId, events) => ipcRenderer.invoke('serviceEvents:appendBatch', runId, events),
    getOpenRun: () => ipcRenderer.invoke('serviceEvents:getOpenRun'),
    list: (runId, options) => ipcRenderer.invoke('serviceEvents:list', runId, options)
  },
  serviceTranscript: {
    cleanUp: (serviceRunId, sessionId) =>
      ipcRenderer.invoke('serviceTranscript:cleanUp', serviceRunId, sessionId),
    cancelCleanup: (sessionId) => ipcRenderer.invoke('serviceTranscript:cancelCleanup', sessionId),
    onCleanupProgress: (callback) => {
      const handler = (_event: unknown, data: Parameters<typeof callback>[0]): void =>
        callback(data)
      ipcRenderer.on('serviceTranscript:cleanupProgress', handler)
      return () => {
        ipcRenderer.removeListener('serviceTranscript:cleanupProgress', handler)
      }
    },
    getSessionForRun: (serviceRunId) =>
      ipcRenderer.invoke('serviceTranscript:getSessionForRun', serviceRunId),
    listSegments: (sessionId, options) =>
      ipcRenderer.invoke('serviceTranscript:listSegments', sessionId, options),
    appendCorrection: (input) => ipcRenderer.invoke('serviceTranscript:appendCorrection', input),
    updateSegmentText: (input) => ipcRenderer.invoke('serviceTranscript:updateSegmentText', input),
    replaceTextInSession: (input) =>
      ipcRenderer.invoke('serviceTranscript:replaceTextInSession', input),
    startAnalysisRun: (input) => ipcRenderer.invoke('serviceTranscript:startAnalysisRun', input),
    completeAnalysisRun: (id, status, failureReason) =>
      ipcRenderer.invoke('serviceTranscript:completeAnalysisRun', id, status, failureReason),
    listAnalysisRuns: (serviceRunId) =>
      ipcRenderer.invoke('serviceTranscript:listAnalysisRuns', serviceRunId),
    exportSession: (sessionId) => ipcRenderer.invoke('serviceTranscript:exportSession', sessionId),
    deleteForRun: (serviceRunId) =>
      ipcRenderer.invoke('serviceTranscript:deleteForRun', serviceRunId),
    pruneSaveLocal: (options) => ipcRenderer.invoke('serviceTranscript:pruneSaveLocal', options)
  },
  serviceTimeline: {
    getCurrent: (serviceRunId) => ipcRenderer.invoke('serviceTimeline:getCurrent', serviceRunId),
    listSegments: (timelineVersionId, options) =>
      ipcRenderer.invoke('serviceTimeline:listSegments', timelineVersionId, options),
    getSummary: (serviceRunId) => ipcRenderer.invoke('serviceTimeline:getSummary', serviceRunId),
    listOverrides: (serviceRunId) =>
      ipcRenderer.invoke('serviceTimeline:listOverrides', serviceRunId),
    listConflicts: (timelineVersionId) =>
      ipcRenderer.invoke('serviceTimeline:listConflicts', timelineVersionId),
    appendOverride: (input) => ipcRenderer.invoke('serviceTimeline:appendOverride', input),
    regenerate: (serviceRunId) => ipcRenderer.invoke('serviceTimeline:regenerate', serviceRunId)
  },
  servicePlanAlignment: {
    getPlanSnapshot: (serviceRunId) =>
      ipcRenderer.invoke('servicePlanAlignment:getPlanSnapshot', serviceRunId),
    getCurrent: (serviceRunId) =>
      ipcRenderer.invoke('servicePlanAlignment:getCurrent', serviceRunId),
    listPairs: (alignmentVersionId, options) =>
      ipcRenderer.invoke('servicePlanAlignment:listPairs', alignmentVersionId, options),
    getSummary: (serviceRunId) =>
      ipcRenderer.invoke('servicePlanAlignment:getSummary', serviceRunId),
    listOverrides: (serviceRunId) =>
      ipcRenderer.invoke('servicePlanAlignment:listOverrides', serviceRunId),
    listConflicts: (alignmentVersionId) =>
      ipcRenderer.invoke('servicePlanAlignment:listConflicts', alignmentVersionId),
    appendOverride: (input) => ipcRenderer.invoke('servicePlanAlignment:appendOverride', input),
    regenerate: (serviceRunId) =>
      ipcRenderer.invoke('servicePlanAlignment:regenerate', serviceRunId)
  },
  serviceTopicDetection: {
    getCurrent: (serviceRunId) =>
      ipcRenderer.invoke('serviceTopicDetection:getCurrent', serviceRunId),
    listOccurrences: (topicVersionId, options) =>
      ipcRenderer.invoke('serviceTopicDetection:listOccurrences', topicVersionId, options),
    getSummary: (serviceRunId) =>
      ipcRenderer.invoke('serviceTopicDetection:getSummary', serviceRunId),
    listOverrides: (serviceRunId) =>
      ipcRenderer.invoke('serviceTopicDetection:listOverrides', serviceRunId),
    listConflicts: (topicVersionId) =>
      ipcRenderer.invoke('serviceTopicDetection:listConflicts', topicVersionId),
    appendOverride: (input) => ipcRenderer.invoke('serviceTopicDetection:appendOverride', input),
    regenerate: (serviceRunId) =>
      ipcRenderer.invoke('serviceTopicDetection:regenerate', serviceRunId),
    cancel: (serviceRunId) => ipcRenderer.invoke('serviceTopicDetection:cancel', serviceRunId)
  },
  serviceFacts: {
    getCurrent: (serviceRunId) => ipcRenderer.invoke('serviceFacts:getCurrent', serviceRunId),
    listOccurrences: (factVersionId, options) =>
      ipcRenderer.invoke('serviceFacts:listOccurrences', factVersionId, options),
    getSummary: (serviceRunId) => ipcRenderer.invoke('serviceFacts:getSummary', serviceRunId),
    listOverrides: (serviceRunId) => ipcRenderer.invoke('serviceFacts:listOverrides', serviceRunId),
    listConflicts: (factVersionId) =>
      ipcRenderer.invoke('serviceFacts:listConflicts', factVersionId),
    appendOverride: (input) => ipcRenderer.invoke('serviceFacts:appendOverride', input),
    regenerate: (serviceRunId) => ipcRenderer.invoke('serviceFacts:regenerate', serviceRunId),
    cancel: (serviceRunId) => ipcRenderer.invoke('serviceFacts:cancel', serviceRunId)
  },
  serviceNotes: {
    getCurrent: (serviceRunId) => ipcRenderer.invoke('serviceNotes:getCurrent', serviceRunId),
    getAccepted: (serviceRunId) => ipcRenderer.invoke('serviceNotes:getAccepted', serviceRunId),
    accept: (serviceRunId) => ipcRenderer.invoke('serviceNotes:accept', serviceRunId),
    appendOverride: (input) => ipcRenderer.invoke('serviceNotes:appendOverride', input),
    regenerateSection: (serviceRunId, sectionIds) =>
      ipcRenderer.invoke('serviceNotes:regenerateSection', serviceRunId, sectionIds),
    revert: (serviceRunId, version) =>
      ipcRenderer.invoke('serviceNotes:revert', serviceRunId, version),
    exportMarkdown: (serviceRunId) =>
      ipcRenderer.invoke('serviceNotes:exportMarkdown', serviceRunId),
    exportJson: (serviceRunId) => ipcRenderer.invoke('serviceNotes:exportJson', serviceRunId),
    cancel: (serviceRunId) => ipcRenderer.invoke('serviceNotes:cancel', serviceRunId),
    generateSlmReview: (serviceRunId, options) =>
      ipcRenderer.invoke('serviceNotes:generateSlmReview', serviceRunId, options)
  },
  studio: {
    available: () => ipcRenderer.invoke('studio:available'),
    open: (session) => ipcRenderer.invoke('studio:open', session),
    onDeck: (callback) => {
      const handle = (_: Electron.IpcRendererEvent, ...args: Parameters<typeof callback>): void =>
        callback(...args)
      ipcRenderer.on('studio:deck', handle)
      return () => {
        ipcRenderer.removeListener('studio:deck', handle)
      }
    }
  },
  serviceArchive: {
    contextMatches: (query, filters) =>
      ipcRenderer.invoke('serviceArchive:contextMatches', query, filters),
    rename: (id, title) => ipcRenderer.invoke('serviceArchive:rename', id, title),
    updateMetadata: (input) => ipcRenderer.invoke('serviceArchive:updateMetadata', input),
    printGuide: (input) => ipcRenderer.invoke('serviceArchive:printGuide', input),
    listLearnedPatterns: (options) =>
      ipcRenderer.invoke('serviceArchive:listLearnedPatterns', options),
    overrideLearnedPattern: (patternId, overrideValue) =>
      ipcRenderer.invoke('serviceArchive:overrideLearnedPattern', patternId, overrideValue),
    dismissLearnedPattern: (patternId) =>
      ipcRenderer.invoke('serviceArchive:dismissLearnedPattern', patternId),
    evaluateLivePatternHint: (input) =>
      ipcRenderer.invoke('serviceArchive:evaluateLivePatternHint', input),
    enqueue: (input) => ipcRenderer.invoke('serviceArchive:enqueue', input),
    getStatus: (jobId) => ipcRenderer.invoke('serviceArchive:getStatus', jobId),
    listStatus: () => ipcRenderer.invoke('serviceArchive:listStatus'),
    cancel: (jobId) => ipcRenderer.invoke('serviceArchive:cancel', jobId),
    reconcile: () => ipcRenderer.invoke('serviceArchive:reconcile'),
    search: (input) => ipcRenderer.invoke('serviceArchive:search', input),
    cancelSearch: (requestId) => ipcRenderer.invoke('serviceArchive:cancelSearch', requestId),
    listServices: (options) => ipcRenderer.invoke('serviceArchive:listServices', options ?? {}),
    getService: (serviceRunId) => ipcRenderer.invoke('serviceArchive:getService', serviceRunId),
    listSavedQueries: () => ipcRenderer.invoke('serviceArchive:listSavedQueries'),
    getSavedQuery: (id) => ipcRenderer.invoke('serviceArchive:getSavedQuery', id),
    createSavedQuery: (input) => ipcRenderer.invoke('serviceArchive:createSavedQuery', input),
    updateSavedQuery: (input) => ipcRenderer.invoke('serviceArchive:updateSavedQuery', input),
    deleteSavedQuery: (id) => ipcRenderer.invoke('serviceArchive:deleteSavedQuery', id),
    reopenSavedQuery: (id) => ipcRenderer.invoke('serviceArchive:reopenSavedQuery', id),
    listCollections: () => ipcRenderer.invoke('serviceArchive:listCollections'),
    getCollection: (id) => ipcRenderer.invoke('serviceArchive:getCollection', id),
    createCollection: (input) => ipcRenderer.invoke('serviceArchive:createCollection', input),
    updateCollection: (input) => ipcRenderer.invoke('serviceArchive:updateCollection', input),
    deleteCollection: (id) => ipcRenderer.invoke('serviceArchive:deleteCollection', id),
    addCollectionItem: (input) => ipcRenderer.invoke('serviceArchive:addCollectionItem', input),
    updateCollectionItem: (input) =>
      ipcRenderer.invoke('serviceArchive:updateCollectionItem', input),
    removeCollectionItem: (itemId) =>
      ipcRenderer.invoke('serviceArchive:removeCollectionItem', itemId),
    reorderCollection: (input) => ipcRenderer.invoke('serviceArchive:reorderCollection', input),
    exportCollection: (input) => ipcRenderer.invoke('serviceArchive:exportCollection', input),
    audit: () => ipcRenderer.invoke('serviceArchive:audit'),
    maintain: (input) => ipcRenderer.invoke('serviceArchive:maintain', input),
    getMaintenanceStatus: (requestId) =>
      ipcRenderer.invoke('serviceArchive:getMaintenanceStatus', requestId),
    cancelMaintenance: (requestId) =>
      ipcRenderer.invoke('serviceArchive:cancelMaintenance', requestId)
  },
  speakerDiarization: {
    previewVoiceSplit: (input) => ipcRenderer.invoke('speakerDiarization:previewVoiceSplit', input),
    applyVoiceSplit: (input) => ipcRenderer.invoke('speakerDiarization:applyVoiceSplit', input),
    cancelVoiceSplit: (input) => ipcRenderer.invoke('speakerDiarization:cancelVoiceSplit', input),
    getPackStatus: () => ipcRenderer.invoke('speakerDiarization:getPackStatus'),
    installPack: () => ipcRenderer.invoke('speakerDiarization:installPack'),
    getCurrent: (serviceRunId) => ipcRenderer.invoke('speakerDiarization:getCurrent', serviceRunId),
    getSummary: (serviceRunId) => ipcRenderer.invoke('speakerDiarization:getSummary', serviceRunId),
    list: (serviceRunId) => ipcRenderer.invoke('speakerDiarization:list', serviceRunId),
    listTurns: (diarizationRunId, options) =>
      ipcRenderer.invoke('speakerDiarization:listTurns', diarizationRunId, options),
    listClusters: (diarizationRunId) =>
      ipcRenderer.invoke('speakerDiarization:listClusters', diarizationRunId),
    regenerate: (serviceRunId) => ipcRenderer.invoke('speakerDiarization:regenerate', serviceRunId),
    cancel: (serviceRunId) => ipcRenderer.invoke('speakerDiarization:cancel', serviceRunId),
    delete: (serviceRunId) => ipcRenderer.invoke('speakerDiarization:delete', serviceRunId),
    splitTurn: (input) => ipcRenderer.invoke('speakerDiarization:splitTurn', input),
    mergeTurns: (input) => ipcRenderer.invoke('speakerDiarization:mergeTurns', input),
    relabelCluster: (input) => ipcRenderer.invoke('speakerDiarization:relabelCluster', input),
    correctBoundary: (input) => ipcRenderer.invoke('speakerDiarization:correctBoundary', input),
    assignTurnCluster: (input) => ipcRenderer.invoke('speakerDiarization:assignTurnCluster', input),
    mergeClusters: (input) => ipcRenderer.invoke('speakerDiarization:mergeClusters', input),
    splitClusterFromTurn: (input) =>
      ipcRenderer.invoke('speakerDiarization:splitClusterFromTurn', input),
    getPlaybackUri: (serviceRunId) =>
      ipcRenderer.invoke('speakerDiarization:getPlaybackUri', serviceRunId)
  },
  speakerIdentity: {
    changeDirectoryPerson: (input) =>
      ipcRenderer.invoke('speakerIdentity:changeDirectoryPerson', input),
    reviewClusterIdentity: (input) =>
      ipcRenderer.invoke('speakerIdentity:reviewClusterIdentity', input),
    getReviewBundle: (serviceRunId) =>
      ipcRenderer.invoke('speakerIdentity:getReviewBundle', serviceRunId),
    listPersons: (options) => ipcRenderer.invoke('speakerIdentity:listPersons', options),
    createPerson: (input) => ipcRenderer.invoke('speakerIdentity:createPerson', input),
    updatePerson: (id, input) => ipcRenderer.invoke('speakerIdentity:updatePerson', id, input),
    tombstonePerson: (id, reason) =>
      ipcRenderer.invoke('speakerIdentity:tombstonePerson', id, reason),
    hardDeletePerson: (id) => ipcRenderer.invoke('speakerIdentity:hardDeletePerson', id),
    listParticipants: (serviceRunId) =>
      ipcRenderer.invoke('speakerIdentity:listParticipants', serviceRunId),
    createParticipant: (input) => ipcRenderer.invoke('speakerIdentity:createParticipant', input),
    linkParticipantToPerson: (participantId, personId) =>
      ipcRenderer.invoke('speakerIdentity:linkParticipantToPerson', participantId, personId),
    listAssignments: (serviceRunId) =>
      ipcRenderer.invoke('speakerIdentity:listAssignments', serviceRunId),
    appendAssignment: (input) => ipcRenderer.invoke('speakerIdentity:appendAssignment', input),
    correctAssignment: (input) => ipcRenderer.invoke('speakerIdentity:correctAssignment', input),
    listSuggestions: (serviceRunId, options) =>
      ipcRenderer.invoke('speakerIdentity:listSuggestions', serviceRunId, options),
    acceptSuggestion: (input) => ipcRenderer.invoke('speakerIdentity:acceptSuggestion', input),
    rejectSuggestion: (suggestionId, reason) =>
      ipcRenderer.invoke('speakerIdentity:rejectSuggestion', suggestionId, reason),
    bulkAcceptSuggestions: (input) =>
      ipcRenderer.invoke('speakerIdentity:bulkAcceptSuggestions', input),
    listConsents: (personId) => ipcRenderer.invoke('speakerIdentity:listConsents', personId),
    grantConsent: (input) => ipcRenderer.invoke('speakerIdentity:grantConsent', input),
    revokeConsent: (consentId) => ipcRenderer.invoke('speakerIdentity:revokeConsent', consentId)
  },
  lyricTracking: {
    getSnapshot: () => ipcRenderer.invoke('lyricTracking:getSnapshot'),
    bindLiveSong: (context) => ipcRenderer.invoke('lyricTracking:bindLiveSong', context),
    unbindLiveSong: (reason) => ipcRenderer.invoke('lyricTracking:unbindLiveSong', reason),
    manualAnchor: (input) => ipcRenderer.invoke('lyricTracking:manualAnchor', input),
    getDiagnostics: (options) => ipcRenderer.invoke('lyricTracking:getDiagnostics', options),
    recordOperatorCue: (input) => ipcRenderer.invoke('lyricTracking:recordOperatorCue', input),
    onSnapshot: (callback) => {
      const handler = (_event: unknown, snapshot: LyricTrackingSessionSnapshot): void =>
        callback(snapshot)
      ipcRenderer.on('lyricTracking:snapshot', handler)
      return () => {
        ipcRenderer.removeListener('lyricTracking:snapshot', handler)
      }
    }
  },
  serviceClock: {
    getSnapshot: () => ipcRenderer.invoke('serviceClock:getSnapshot'),
    listMappings: (runId) => ipcRenderer.invoke('serviceClock:listMappings', runId),
    appendMapping: (input) => ipcRenderer.invoke('serviceClock:appendMapping', input),
    closeMapping: (segmentId, observationEndUs, closedAt) =>
      ipcRenderer.invoke('serviceClock:closeMapping', segmentId, observationEndUs, closedAt)
  },
  recording: {
    start: (input) => ipcRenderer.invoke('recording:start', input),
    stop: () => ipcRenderer.invoke('recording:stop'),
    status: () => ipcRenderer.invoke('recording:status'),
    list: () => ipcRenderer.invoke('recording:list'),
    wipe: () => ipcRenderer.invoke('recording:wipe'),
    prune: () => ipcRenderer.invoke('recording:prune'),
    addMappingSegment: (segmentId) => ipcRenderer.invoke('recording:addMappingSegment', segmentId),
    recordDiscontinuity: (reason) => ipcRenderer.invoke('recording:recordDiscontinuity', reason),
    pushFrame: (interleaved) => ipcRenderer.send('recording:push-frame', interleaved),
    transcribe: (serviceRunId, options) =>
      ipcRenderer.invoke('recording:transcribe', serviceRunId, options),
    cancelTranscribe: (serviceRunId) =>
      ipcRenderer.invoke('recording:transcribeCancel', serviceRunId),
    onTranscribeProgress: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        progress: import('../shared/serviceRecording').TranscribeRecordingProgress
      ): void => callback(progress)
      ipcRenderer.on('recording:transcribe-progress', listener)
      return () => ipcRenderer.removeListener('recording:transcribe-progress', listener)
    }
  },
  project: {
    checkFiles: (files) => ipcRenderer.invoke('project:checkFiles', files),
    inspectPortable: (id, file) => ipcRenderer.invoke('project:inspectPortable', id, file),
    openPortable: (id, songs) => ipcRenderer.invoke('project:openPortable', id, songs),
    cancelPortable: (id) => ipcRenderer.invoke('project:cancelPortable', id),
    reviewExport: (id, plan) => ipcRenderer.invoke('project:reviewExport', id, plan),
    publishExport: (id, confirmed) => ipcRenderer.invoke('project:publishExport', id, confirmed),
    cancelExport: (id) => ipcRenderer.invoke('project:cancelExport', id),
    onExportProgress: (callback) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        id: string,
        done: number,
        total: number
      ): void => callback(id, done, total)
      ipcRenderer.on('project:exportProgress', handler)
      return () => ipcRenderer.removeListener('project:exportProgress', handler)
    },
    duplicate: (plan, name, date) => ipcRenderer.invoke('project:duplicate', plan, name, date),
    checkpoint: (plan, name) => ipcRenderer.invoke('project:checkpoint', plan, name),
    history: (plan) => ipcRenderer.invoke('project:history', plan),
    previewCheckpoint: (plan, id) => ipcRenderer.invoke('project:previewCheckpoint', plan, id),
    getDefaultDirectory: () => ipcRenderer.invoke('project:getDefaultDirectory'),
    create: (name, path, initialItems, initialSlidesData) =>
      ipcRenderer.invoke('project:create', name, path, initialItems, initialSlidesData),
    open: (path) => ipcRenderer.invoke('project:open', path),
    save: (metadata, items, slidesData) =>
      ipcRenderer.invoke('project:save', metadata, items, slidesData),
    autosave: (snapshot) => ipcRenderer.invoke('project:autosave', snapshot),
    probeAutosave: () => ipcRenderer.invoke('project:autosave:probe'),
    discardAutosave: () => ipcRenderer.invoke('project:autosave:discard')
  },
  songs: {
    getAll: () => ipcRenderer.invoke('songs:getAll'),
    getById: (id, options) => ipcRenderer.invoke('songs:getById', id, options),
    listVersions: (songId) => ipcRenderer.invoke('songs:listVersions', songId),
    getStructure: (songId, options) => ipcRenderer.invoke('songs:getStructure', songId, options),
    saveContentVersion: (input) => ipcRenderer.invoke('songs:saveContentVersion', input),
    search: (query, limit) => ipcRenderer.invoke('songs:search', query, limit),
    rebuildFts: () => ipcRenderer.invoke('songs:rebuildFts'),
    toggleFavorite: (id) => ipcRenderer.invoke('songs:toggleFavorite', id),
    logRecentUsage: (id) => ipcRenderer.invoke('songs:logRecentUsage', id),
    getRecent: (limit) => ipcRenderer.invoke('songs:getRecent', limit),
    getMostUsed: (limit) => ipcRenderer.invoke('songs:getMostUsed', limit),
    getSuggestedStarters: (limit) => ipcRenderer.invoke('songs:getSuggestedStarters', limit),
    create: (songData, tagNames) => ipcRenderer.invoke('songs:create', songData, tagNames),
    update: (id, songData, tagNames) => ipcRenderer.invoke('songs:update', id, songData, tagNames),
    delete: (id) => ipcRenderer.invoke('songs:delete', id),
    scanAnomalies: (input) => ipcRenderer.invoke('songs:scanAnomalies', input),
    recordAnomalyReview: (input) => ipcRenderer.invoke('songs:recordAnomalyReview', input),
    scanTaxonomySuggestions: (input) => ipcRenderer.invoke('songs:scanTaxonomySuggestions', input),
    recordTaxonomyReview: (input) => ipcRenderer.invoke('songs:recordTaxonomyReview', input)
  },
  app: {
    signalReady: () => ipcRenderer.send('renderer-ready'),
    onMenuAction: (callback: (action: string) => void): (() => void) => {
      const handler = (_event: unknown, action: string): void => callback(action)
      ipcRenderer.on('menu-action', handler)
      return () => {
        ipcRenderer.removeListener('menu-action', handler)
      }
    },
    checkForUpdates: () => ipcRenderer.invoke('app:checkForUpdates'),
    downloadUpdate: () => ipcRenderer.invoke('app:downloadUpdate'),
    installUpdate: () => ipcRenderer.invoke('app:installUpdate'),
    exportBackup: () => ipcRenderer.invoke('app:exportBackup'),
    importBackup: () => ipcRenderer.invoke('app:importBackup'),
    writeClipboardText: (text) => ipcRenderer.invoke('app:writeClipboardText', text),
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url)
  },
  diagnostics: {
    log: (payload) => ipcRenderer.invoke('diagnostics:log', payload),
    openLogs: () => ipcRenderer.invoke('diagnostics:open-logs'),
    export: () => ipcRenderer.invoke('diagnostics:export'),
    status: () => ipcRenderer.invoke('diagnostics:status'),
    memory: () => ipcRenderer.invoke('diagnostics:memory')
  },
  window: {
    onExitRequested: (callback) => {
      const listener = (_event: unknown, id: number): void => callback(id)
      ipcRenderer.on('window:request-exit', listener)
      ipcRenderer.send('window:exit-response', 'ready')
      return () => {
        ipcRenderer.removeListener('window:request-exit', listener)
      }
    },
    resolveExit: (id, allow) => ipcRenderer.send('window:exit-response', id, allow),
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    onStateChange: (callback: (isMaximized: boolean) => void): (() => void) => {
      const handler = (_event: unknown, isMaximized: boolean): void => callback(isMaximized)
      ipcRenderer.on('window-state-changed', handler)
      return () => {
        ipcRenderer.removeListener('window-state-changed', handler)
      }
    },
    onOutputWindowReady: (callback): (() => void) => {
      const handler = (
        _event: unknown,
        info: { role: 'audience' | 'stage' | 'stream'; routeId?: string }
      ): void => callback(info)
      ipcRenderer.on('outputs:window-ready', handler)
      return () => {
        ipcRenderer.removeListener('outputs:window-ready', handler)
      }
    },
    standby: (hold) => ipcRenderer.invoke('outputs:standby', hold),
    getOpenOutputWindows: () => ipcRenderer.invoke('window:getOpenOutputWindows'),
    onOutputWindowsChanged: (
      callback: (state: { audience: boolean; stage: boolean; stream: boolean }) => void
    ): (() => void) => {
      const handler = (
        _event: unknown,
        state: { audience: boolean; stage: boolean; stream: boolean }
      ): void => callback(state)
      ipcRenderer.on('outputs:windows-changed', handler)
      return () => {
        ipcRenderer.removeListener('outputs:windows-changed', handler)
      }
    }
  },
  production: {
    begin: (to) => ipcRenderer.invoke('production:begin', to),
    send: (session, layers) => ipcRenderer.invoke('production:send', session, layers),
    end: (session) => ipcRenderer.invoke('production:end', session),
    listen: (callback) => {
      const handler = (
        _: Electron.IpcRendererEvent,
        layers: import('../shared/production').Layers
      ): void => callback(layers)
      ipcRenderer.on('production:update', handler)
      return () => {
        ipcRenderer.removeListener('production:update', handler)
      }
    }
  },
  audience: {
    sendSyncPayload: (payload) => ipcRenderer.send('audience:sync-payload', payload),
    onSyncPayload: (callback: (payload: AudiencePayload) => void): (() => void) => {
      const handler = (_event: unknown, payload: AudiencePayload): void => callback(payload)
      ipcRenderer.on('audience:sync-payload', handler)
      return () => {
        ipcRenderer.removeListener('audience:sync-payload', handler)
      }
    },
    openWindow: (displayId, options) => ipcRenderer.invoke('audience:open', displayId, options),
    closeWindow: () => ipcRenderer.invoke('audience:close')
  },
  stage: {
    sendSyncPayload: (payload) => ipcRenderer.send('stage:sync-payload', payload),
    sendRouteSyncPayload: (routeId, payload) =>
      ipcRenderer.send('stage:sync-route-payload', routeId, payload),
    onSyncPayload: (callback): (() => void) => {
      const subscription = (_event: unknown, payload: StagePayload): void => callback(payload)
      ipcRenderer.on('stage:sync-payload', subscription)
      return () => {
        ipcRenderer.removeListener('stage:sync-payload', subscription)
      }
    },
    openWindow: (displayId) => ipcRenderer.invoke('stage:open', displayId),
    openRouteWindow: (routeId, displayId) =>
      ipcRenderer.invoke('stage:openRoute', routeId, displayId),
    closeWindow: () => ipcRenderer.invoke('stage:close'),
    closeRouteWindow: (routeId) => ipcRenderer.invoke('stage:closeRoute', routeId)
  },
  stageRuntime: {
    getSnapshot: () => ipcRenderer.invoke('stageRuntime:getSnapshot'),
    applyCountdown: (command) => ipcRenderer.invoke('stageRuntime:applyCountdown', command),
    applyMessage: (command) => ipcRenderer.invoke('stageRuntime:applyMessage', command),
    onChanged: (callback) => {
      const handler = (_event: unknown, snapshot: unknown): void =>
        callback(snapshot as import('../shared/stageRuntime').StageRuntimeSnapshot)
      ipcRenderer.on('stageRuntime:changed', handler)
      return () => {
        ipcRenderer.removeListener('stageRuntime:changed', handler)
      }
    }
  },
  ndi: {
    getStatus: () => ipcRenderer.invoke('ndi:getStatus'),
    applySettings: (settings) => ipcRenderer.invoke('ndi:applySettings', settings),
    start: () => ipcRenderer.invoke('ndi:start'),
    stop: () => ipcRenderer.invoke('ndi:stop'),
    onChanged: (callback) => {
      const handler = (_event: unknown, status: unknown): void =>
        callback(status as import('../shared/ndi').NdiRuntimeStatus)
      ipcRenderer.on('ndi:changed', handler)
      return () => {
        ipcRenderer.removeListener('ndi:changed', handler)
      }
    },
    onStreamWindowReady: (callback) => {
      const handler = (): void => callback()
      ipcRenderer.on('ndi:stream-window-ready', handler)
      return () => {
        ipcRenderer.removeListener('ndi:stream-window-ready', handler)
      }
    }
  },
  entitlements: {
    getSnapshot: () => ipcRenderer.invoke('entitlements:getSnapshot'),
    refresh: () => ipcRenderer.invoke('entitlements:refresh'),
    setContext: (context) => ipcRenderer.invoke('entitlements:setContext', context),
    selectProvider: (kind) => ipcRenderer.invoke('entitlements:selectProvider', kind),
    setFixtureScenario: (scenario) =>
      ipcRenderer.invoke('entitlements:setFixtureScenario', scenario),
    getProviderKind: () => ipcRenderer.invoke('entitlements:getProviderKind'),
    fixturesAllowed: () => ipcRenderer.invoke('entitlements:fixturesAllowed'),
    getRunDeferredChange: () => ipcRenderer.invoke('entitlements:getRunDeferredChange'),
    onChanged: (callback) => {
      const handler = (_event: unknown, snapshot: unknown): void =>
        callback(snapshot as import('../shared/entitlements').PublicEntitlementSnapshot)
      ipcRenderer.on('entitlements:changed', handler)
      return () => {
        ipcRenderer.removeListener('entitlements:changed', handler)
      }
    },
    onRunDeferredChanged: (callback) => {
      const handler = (_event: unknown, change: unknown): void =>
        callback(
          change as import('../shared/capabilities/runSnapshot').RunCapabilityDeferredChange | null
        )
      ipcRenderer.on('entitlements:runDeferredChanged', handler)
      return () => {
        ipcRenderer.removeListener('entitlements:runDeferredChanged', handler)
      }
    }
  },
  stream: {
    sendSyncPayload: (payload) => ipcRenderer.send('stream:sync-payload', payload),
    onSyncPayload: (callback): (() => void) => {
      const subscription = (_event: unknown, payload: StreamPayload): void => callback(payload)
      ipcRenderer.on('stream:sync-payload', subscription)
      return () => {
        ipcRenderer.removeListener('stream:sync-payload', subscription)
      }
    },
    openWindow: (displayId, options) => ipcRenderer.invoke('stream:open', displayId, options),
    closeWindow: () => ipcRenderer.invoke('stream:close')
  },
  bible: {
    install: (taskId: string) => ipcRenderer.invoke('bible:install', taskId),
    getInstalled: () => ipcRenderer.invoke('bible:getInstalled'),
    uninstall: (translationId: string) => ipcRenderer.invoke('bible:uninstall', translationId),
    getBooks: (translationId: string) => ipcRenderer.invoke('bible:getBooks', translationId),
    getChaptersCount: (translationId: string, bookNumber: number) =>
      ipcRenderer.invoke('bible:getChaptersCount', translationId, bookNumber),
    getVersesCount: (translationId: string, bookNumber: number, chapter: number) =>
      ipcRenderer.invoke('bible:getVersesCount', translationId, bookNumber, chapter),
    getVersesByRange: (
      translationId: string,
      bookNumber: number,
      chapter: number,
      start?: number | null,
      end?: number | null
    ) =>
      ipcRenderer.invoke('bible:getVersesByRange', translationId, bookNumber, chapter, start, end),
    getVersesByBook: (translationId: string, bookNumber: number) =>
      ipcRenderer.invoke('bible:getVersesByBook', translationId, bookNumber),
    getVersesForSelection: (translationId: string, selection) =>
      ipcRenderer.invoke('bible:getVersesForSelection', translationId, selection),
    resolveSelectionVerses: (selection, options) =>
      ipcRenderer.invoke('bible:resolveSelectionVerses', selection, options),
    enrichSearchHitsWithSecondary: (primaryTranslationId, secondaryTranslationId, hits) =>
      ipcRenderer.invoke(
        'bible:enrichSearchHitsWithSecondary',
        primaryTranslationId,
        secondaryTranslationId,
        hits
      ),
    alignSecondaryForPrimaryVerses: (
      primaryVerses,
      secondaryTranslationId: string,
      secondaryLabel: string
    ) =>
      ipcRenderer.invoke(
        'bible:alignSecondaryForPrimaryVerses',
        primaryVerses,
        secondaryTranslationId,
        secondaryLabel
      ),
    getVersesByCanonicalIds: (translationId: string, refs) =>
      ipcRenderer.invoke('bible:getVersesByCanonicalIds', translationId, refs),
    search: (translationId: string, query: string, limit?: number) =>
      ipcRenderer.invoke('bible:search', translationId, query, limit),
    hydrateCanonicalRefs: (translationId, refs) =>
      ipcRenderer.invoke('bible:hydrateCanonicalRefs', translationId, refs),
    getFavorites: () => ipcRenderer.invoke('bible:getFavorites'),
    addFavorite: (segments) => ipcRenderer.invoke('bible:addFavorite', segments),
    deleteFavorite: (id: string) => ipcRenderer.invoke('bible:deleteFavorite', id),
    parseReference: (
      input: string,
      languageTag?: string | null,
      mode?: 'typed' | 'spoken' | 'auto'
    ) => ipcRenderer.invoke('bible:parseReference', input, languageTag, mode),
    onInstallProgress: (
      callback: (data: {
        taskId: string
        translationId: string
        name: string
        progress: number
        status: string
        error?: string
      }) => void
    ): (() => void) => {
      const handler = (
        _event: unknown,
        data: {
          taskId: string
          translationId: string
          name: string
          progress: number
          status: string
          error?: string
        }
      ): void => callback(data)
      ipcRenderer.on('bible:install-progress', handler)
      return () => {
        ipcRenderer.removeListener('bible:install-progress', handler)
      }
    }
  },
  retrieval: {
    getChunkGenerationStatus: () => ipcRenderer.invoke('retrieval:getChunkGenerationStatus'),
    startChunkGeneration: (types) => ipcRenderer.invoke('retrieval:startChunkGeneration', types),
    onChunkGenerationProgress: (callback) => {
      const handler = (_event: unknown, payload: Parameters<typeof callback>[0]): void =>
        callback(payload)
      ipcRenderer.on('retrieval:chunk-generation-progress', handler)
      return () => {
        ipcRenderer.removeListener('retrieval:chunk-generation-progress', handler)
      }
    },
    listModels: () => ipcRenderer.invoke('retrieval:listModels'),
    getModelStatus: () => ipcRenderer.invoke('retrieval:getModelStatus'),
    installModel: (modelId) => ipcRenderer.invoke('retrieval:installModel', modelId),
    activateModel: (modelId) => ipcRenderer.invoke('retrieval:activateModel', modelId),
    removeModel: (modelId) => ipcRenderer.invoke('retrieval:removeModel', modelId),
    setDesiredTier: (tier) => ipcRenderer.invoke('retrieval:setDesiredTier', tier),
    onModelInstallProgress: (callback) => {
      const handler = (_event: unknown, payload: Parameters<typeof callback>[0]): void =>
        callback(payload)
      ipcRenderer.on('retrieval:model-install-progress', handler)
      return () => {
        ipcRenderer.removeListener('retrieval:model-install-progress', handler)
      }
    },
    search: (query, options) => ipcRenderer.invoke('retrieval:search', query, options)
  },
  structuredGeneration: {
    run: (payload) => ipcRenderer.invoke('structuredGeneration:run', payload),
    cancel: (runId) => ipcRenderer.invoke('structuredGeneration:cancel', runId),
    getStatus: () => ipcRenderer.invoke('structuredGeneration:getStatus'),
    listModels: () => ipcRenderer.invoke('structuredGeneration:listModels'),
    installModel: (modelId) => ipcRenderer.invoke('structuredGeneration:installModel', modelId),
    activateModel: (modelId) => ipcRenderer.invoke('structuredGeneration:activateModel', modelId),
    removeModel: (modelId) => ipcRenderer.invoke('structuredGeneration:removeModel', modelId),
    onInstallProgress: (callback) => {
      const handler = (_event: unknown, payload: Parameters<typeof callback>[0]): void =>
        callback(payload)
      ipcRenderer.on('structuredGeneration:install-progress', handler)
      return () => {
        ipcRenderer.removeListener('structuredGeneration:install-progress', handler)
      }
    }
  },
  slides: {
    getAll: () => ipcRenderer.invoke('slides:getAll'),
    getById: (id) => ipcRenderer.invoke('slides:getById', id),
    create: (slideData) => ipcRenderer.invoke('slides:create', slideData),
    update: (id, slideData) => ipcRenderer.invoke('slides:update', id, slideData),
    delete: (id) => ipcRenderer.invoke('slides:delete', id),
    clone: (id) => ipcRenderer.invoke('slides:clone', id),
    toggleFavorite: (id) => ipcRenderer.invoke('slides:toggleFavorite', id),
    logUsage: (id) => ipcRenderer.invoke('slides:logUsage', id),
    getRecentUsed: (limit) => ipcRenderer.invoke('slides:getRecentUsed', limit),
    getMostUsed: (limit) => ipcRenderer.invoke('slides:getMostUsed', limit),
    getFavorites: (limit) => ipcRenderer.invoke('slides:getFavorites', limit),
    importPptx: (filePath?: string) => ipcRenderer.invoke('slides:importPptx', filePath),
    importPowerPoint: () => ipcRenderer.invoke('slides:importPowerPoint'),
    completePptxFromPdfPages: (title, pages, visualSource) =>
      ipcRenderer.invoke('slides:completePptxFromPdfPages', title, pages, visualSource),
    importOdp: () => ipcRenderer.invoke('slides:importOdp'),
    saveImportedPdf: (title, pages) => ipcRenderer.invoke('slides:saveImportedPdf', title, pages),
    parseForAgenda: (filePath) => ipcRenderer.invoke('slides:parseForAgenda', filePath),
    materializePdfForAgenda: (title, pages, options) =>
      ipcRenderer.invoke('slides:materializePdfForAgenda', title, pages, options)
  },
  workspacePopout: {
    getPopoutUrl: () => ipcRenderer.invoke('workspacePopout:getPopoutUrl'),
    setPendingBounds: (entries) => ipcRenderer.invoke('workspacePopout:setPendingBounds', entries),
    list: () => ipcRenderer.invoke('workspacePopout:list'),
    broadcastTheme: (theme) => ipcRenderer.invoke('workspacePopout:broadcastTheme', theme),
    relocateAll: () => ipcRenderer.invoke('workspacePopout:relocateAll'),
    closeAll: (options) => ipcRenderer.invoke('workspacePopout:closeAll', options),
    onBoundsChanged: (callback) => {
      const handler = (_event: unknown, payload: unknown): void => callback(payload as never)
      ipcRenderer.on('workspacePopout:bounds-changed', handler)
      return () => ipcRenderer.removeListener('workspacePopout:bounds-changed', handler)
    },
    onRedockAll: (callback) => {
      const handler = (): void => callback()
      ipcRenderer.on('workspacePopout:redock-all', handler)
      return () => ipcRenderer.removeListener('workspacePopout:redock-all', handler)
    },
    onThemeSync: (callback) => {
      const handler = (
        _event: unknown,
        theme: import('../shared/operatorAppearance').OperatorTheme
      ): void => callback(theme)
      ipcRenderer.on('workspacePopout:theme-sync', handler)
      return () => ipcRenderer.removeListener('workspacePopout:theme-sync', handler)
    }
  },
  media: {
    getCategoryContents: (mediaType, folderId) =>
      ipcRenderer.invoke('media:getCategoryContents', mediaType, folderId),
    createFolder: (name, mediaType, parentId) =>
      ipcRenderer.invoke('media:createFolder', name, mediaType, parentId),
    deleteFolder: (id) => ipcRenderer.invoke('media:deleteFolder', id),
    renameFolder: (id, name) => ipcRenderer.invoke('media:renameFolder', id, name),
    importFiles: (mediaType, folderId) =>
      ipcRenderer.invoke('media:importFiles', mediaType, folderId),
    importFromPaths: (filePaths, mediaType, folderId) =>
      ipcRenderer.invoke('media:importFromPaths', filePaths, mediaType, folderId),
    deleteItem: (id) => ipcRenderer.invoke('media:deleteItem', id),
    renameItem: (id, title) => ipcRenderer.invoke('media:renameItem', id, title),
    getRecent: (limit) => ipcRenderer.invoke('media:getRecent', limit),
    search: (query, limit) => ipcRenderer.invoke('media:search', query, limit),
    toggleFavorite: (id) => ipcRenderer.invoke('media:toggleFavorite', id),
    logUsage: (id) => ipcRenderer.invoke('media:logUsage', id),
    getRecentUsed: (limit) => ipcRenderer.invoke('media:getRecentUsed', limit),
    getMostUsed: (limit) => ipcRenderer.invoke('media:getMostUsed', limit),
    getFavorites: (limit) => ipcRenderer.invoke('media:getFavorites', limit),
    reprocessMetadata: (id) => ipcRenderer.invoke('media:reprocessMetadata', id),
    reprocessMissingThumbnails: () => ipcRenderer.invoke('media:reprocessMissingThumbnails'),
    updateOptions: (id, loop, preload) =>
      ipcRenderer.invoke('media:updateOptions', id, loop, preload),
    updateAudioTopology: (id, topologyJson) =>
      ipcRenderer.invoke('media:updateAudioTopology', id, topologyJson),
    updateAudioChannel: (id, channelId, patch) =>
      ipcRenderer.invoke('media:updateAudioChannel', id, channelId, patch),
    removeDuplicate: (id, file, original) =>
      ipcRenderer.invoke('media:removeDuplicate', id, file, original),
    inspectLibrary: () => ipcRenderer.invoke('media:inspectLibrary'),
    checkMissing: () => ipcRenderer.invoke('media:checkMissing'),
    relinkItem: (id, newPath) => ipcRenderer.invoke('media:relinkFile', id, newPath),
    autoRelinkFolder: (folderPath) => ipcRenderer.invoke('media:autoRelinkFolder', folderPath),
    onImportProgress: (
      callback: (data: {
        current: number
        total: number
        fileName: string
        phase: string
        progress: number
      }) => void
    ) => {
      ipcRenderer.on('media:importProgress', (_event, data) => callback(data))
      return () => ipcRenderer.removeAllListeners('media:importProgress')
    }
  },
  operatorBus: {
    syncState: (patch) => ipcRenderer.invoke('operatorBus:syncState', patch),
    onDispatch: (callback): (() => void) => {
      const handler = (
        _event: unknown,
        payload: {
          requestId: string
          request: import('../shared/productionControl').ProductionCommandRequest
        }
      ): void => callback(payload)
      ipcRenderer.on('operatorBus:dispatch', handler)
      return () => {
        ipcRenderer.removeListener('operatorBus:dispatch', handler)
      }
    },
    sendResult: (requestId, result) => {
      ipcRenderer.send('operatorBus:result', { requestId, result })
    }
  }
}

// Output windows only subscribe to their own feed. Never expose raw IPC.
if (process.contextIsolated && process.isMainFrame) {
  const role = process.argv.find((arg) => arg.startsWith('--versai-output='))?.split('=')[1]
  if (role === 'audience' || role === 'stage' || role === 'stream') {
    contextBridge.exposeInMainWorld('api', {
      [role]: { onSyncPayload: api[role].onSyncPayload },
      ...(role === 'stage' ? {} : { production: { listen: api.production!.listen } })
    })
  } else if (role === undefined) {
    const { electron, chrome, node } = process.versions
    contextBridge.exposeInMainWorld('electron', {
      process: { versions: { electron, chrome, node } }
    })
    contextBridge.exposeInMainWorld('api', api)
  }
}
