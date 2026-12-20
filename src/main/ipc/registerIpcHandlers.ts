import { registerStudioHandlers } from './handlers/studio'
import { registerOperatorHelp } from './handlers/operatorHelp'
import { registerRecordingLyricsHandler } from './handlers/recordingLyrics'
import { registerDiagnosticsHandlers } from '../diagnostics'
import { registerConfigHandlers } from './handlers/config'
import { registerWindowHandlers } from './handlers/window'
import { registerFsHandlers } from './handlers/fs'
import { registerDisplayHandlers } from './handlers/display'
import { registerSettingsHandlers } from './handlers/settings'
import { registerAppHandlers } from './handlers/app'
import { registerSongHandlers } from './handlers/songs'
import { registerSlideHandlers } from './handlers/slides'
import { registerProjectHandlers } from './handlers/project'
import { registerBibleHandlers } from './handlers/bible'
import { registerMediaHandlers } from './handlers/media'
import { registerOutputHandlers } from './handlers/outputs'
import { registerRetrievalHandlers } from './handlers/retrieval'
import { registerAudioHandlers } from './handlers/audio'
import { registerTranscriptionHandlers } from './handlers/transcription'
import { registerServiceEventsHandlers } from './handlers/serviceEvents'
import { registerServiceTranscriptHandlers } from './handlers/serviceTranscript'
import { registerServiceTimelineHandlers } from './handlers/serviceTimeline'
import { registerServicePlanAlignmentHandlers } from './handlers/servicePlanAlignment'
import { registerServiceTopicDetectionHandlers } from './handlers/serviceTopicDetection'
import { registerServiceFactsHandlers } from './handlers/serviceFacts'
import { registerServiceNotesHandlers } from './handlers/serviceNotes'
import { registerServiceArchiveHandlers } from './handlers/serviceArchive'
import { registerServiceClockHandlers } from './handlers/serviceClock'
import { registerRecordingHandlers } from './handlers/recording'
import { registerSpeakerDiarizationHandlers } from './handlers/speakerDiarization'
import { registerSpeakerIdentityHandlers } from './handlers/speakerIdentity'
import { registerLyricTrackingHandlers } from './handlers/lyricTracking'
import { registerStageRuntimeHandlers } from './handlers/stageRuntime'
import { registerNdiHandlers } from './handlers/ndi'
import { registerEntitlementHandlers } from './handlers/entitlements'
import { registerWorkspacePopoutHandlers } from './handlers/workspacePopouts'
import { registerStructuredGenerationHandlers } from './handlers/structuredGeneration'
import { registerLocalControlHandlers } from './handlers/localControl'
import { registerMidiControlHandlers } from './handlers/midiControl'
import { registerLightingControlHandlers } from './handlers/lightingControl'
import { registerTimecodeCuesHandlers } from './handlers/timecodeCues'
import { registerAutomationWorkspaceHandlers } from './handlers/automationWorkspace'
import { registerOperatorBusHandlers } from './handlers/operatorBus'
import { installArchiveIngestRuntime } from '../serviceArchive/installRuntime'

export function registerIpcHandlers(): void {
  registerDiagnosticsHandlers()
  registerConfigHandlers()
  registerWindowHandlers()
  registerFsHandlers()
  registerDisplayHandlers()
  registerSettingsHandlers()
  registerAppHandlers()
  registerSongHandlers()
  registerOperatorHelp()
  registerRecordingLyricsHandler()
  registerSlideHandlers()
  registerProjectHandlers()
  registerBibleHandlers()
  registerMediaHandlers()
  registerOutputHandlers()
  registerRetrievalHandlers()
  registerAudioHandlers()
  registerTranscriptionHandlers()
  registerServiceEventsHandlers()
  registerServiceTranscriptHandlers()
  registerServiceTimelineHandlers()
  registerServicePlanAlignmentHandlers()
  registerServiceTopicDetectionHandlers()
  registerServiceFactsHandlers()
  registerServiceNotesHandlers()
  registerStudioHandlers()
  registerServiceArchiveHandlers()
  // Production document loader + live-yield + userData disk volume (idempotent).
  installArchiveIngestRuntime()
  registerServiceClockHandlers()
  registerRecordingHandlers()
  registerSpeakerDiarizationHandlers()
  registerSpeakerIdentityHandlers()
  registerLyricTrackingHandlers()
  registerStageRuntimeHandlers()
  registerNdiHandlers()
  registerEntitlementHandlers()
  registerWorkspacePopoutHandlers()
  registerStructuredGenerationHandlers()
  registerLocalControlHandlers()
  registerMidiControlHandlers()
  registerLightingControlHandlers()
  registerTimecodeCuesHandlers()
  registerAutomationWorkspaceHandlers()
  registerOperatorBusHandlers()
}
