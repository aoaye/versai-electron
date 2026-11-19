import type { OpenOutputWindowsState, OutputProfile } from '../../../shared/types'

export interface ProgramAudioMuteFlags {
  muteLiveMonitor: boolean
  muteAudience: boolean
  muteStream: boolean
}

/**
 * Determine which renderer owns unmuted program audio so at most one `<video>`/`<audio>`
 * element plays sound at a time (zero echo when Audience/Stream are open; local Live Monitor
 * fallback when testing on a single screen with no external output window open).
 */
export function resolveProgramAudioMuteFlags(params: {
  openOutputWindows: OpenOutputWindowsState
  audioRoutingEnabled: boolean
  streamBackgroundMode?: OutputProfile['backgroundMode']
}): ProgramAudioMuteFlags {
  if (params.audioRoutingEnabled) {
    return {
      muteLiveMonitor: false,
      muteAudience: true,
      muteStream: true
    }
  }

  if (params.openOutputWindows.audience) {
    return {
      muteLiveMonitor: true,
      muteAudience: false,
      muteStream: true
    }
  }

  if (params.openOutputWindows.stream && params.streamBackgroundMode === 'theme') {
    return {
      muteLiveMonitor: true,
      muteAudience: true,
      muteStream: false
    }
  }

  return {
    muteLiveMonitor: false,
    muteAudience: true,
    muteStream: true
  }
}
