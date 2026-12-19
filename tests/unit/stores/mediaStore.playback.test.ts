import { useMediaStore, createDefaultPlayback } from '../../../src/renderer/src/stores/mediaStore'
import { resolveProgramAudioMuteFlags } from '../../../src/renderer/src/outputs/audioOwner'

describe('mediaStore playback & livePlayback sync (CLN-16)', () => {
  beforeEach(() => {
    useMediaStore.setState({
      previewBackgroundMedia: '',
      liveBackgroundMedia: '',
      playback: createDefaultPlayback(),
      livePlayback: createDefaultPlayback()
    })
  })

  it('reopens the current live clip without resetting position, pause or mute', () => {
    const store = useMediaStore.getState()
    store.setLiveBackgroundMedia('C:/Videos/hymn.mp4')
    store.setLivePlayback({ currentTime: 42, isPlaying: false, isMuted: false })
    store.setPreviewBackgroundMedia('C:/Videos/next.mp4')
    store.setPreviewBackgroundMedia('c:/videos/Hymn.mp4')
    expect(useMediaStore.getState().playback).toEqual(useMediaStore.getState().livePlayback)
    expect(useMediaStore.getState().playback).toMatchObject({
      currentTime: 42,
      isPlaying: false,
      isMuted: false
    })
  })

  it('keeps distinct case-sensitive paths on separate clocks', () => {
    const store = useMediaStore.getState()
    store.setLiveBackgroundMedia('/media/song.mp4')
    store.setPreviewBackgroundMedia('/media/Song.mp4')
    store.seekPlayback(42)
    expect(useMediaStore.getState().livePlayback.currentTime).toBe(0)
  })

  it('syncs togglePlaybackMuted, togglePlaybackPlaying, and togglePlaybackLooping to livePlayback when preview and live match', () => {
    useMediaStore.setState({
      previewBackgroundMedia: 'C:\\Media\\Loops\\worship.mp4',
      liveBackgroundMedia: 'c:/media/loops/worship.mp4'
    })

    useMediaStore.getState().togglePlaybackMuted()
    expect(useMediaStore.getState().playback.isMuted).toBe(false)
    expect(useMediaStore.getState().livePlayback.isMuted).toBe(false)

    useMediaStore.getState().togglePlaybackPlaying()
    expect(useMediaStore.getState().playback.isPlaying).toBe(false)
    expect(useMediaStore.getState().livePlayback.isPlaying).toBe(false)

    useMediaStore.getState().togglePlaybackLooping()
    expect(useMediaStore.getState().playback.isLooping).toBe(false)
    expect(useMediaStore.getState().livePlayback.isLooping).toBe(false)
  })

  it('does not mutate livePlayback when preview is showing a different clip than live', () => {
    useMediaStore.setState({
      previewBackgroundMedia: 'C:/Media/clip-a.mp4',
      liveBackgroundMedia: 'C:/Media/clip-b.mp4'
    })

    useMediaStore.getState().togglePlaybackMuted()
    expect(useMediaStore.getState().playback.isMuted).toBe(false)
    expect(useMediaStore.getState().livePlayback.isMuted).toBe(true)

    useMediaStore.getState().toggleLivePlaybackMuted()
    expect(useMediaStore.getState().livePlayback.isMuted).toBe(false)
    expect(useMediaStore.getState().playback.isMuted).toBe(false)

    useMediaStore.getState().seekLivePlayback(42)
    expect(useMediaStore.getState().livePlayback.currentTime).toBe(42)
    expect(useMediaStore.getState().playback.currentTime).toBe(0)
  })

  it('mirrors livePlayback toggles back to playback when preview and live share the same clip', () => {
    useMediaStore.setState({
      previewBackgroundMedia: 'C:/Media/shared.mp4',
      liveBackgroundMedia: 'C:/Media/shared.mp4'
    })

    useMediaStore.getState().toggleLivePlaybackMuted()
    expect(useMediaStore.getState().livePlayback.isMuted).toBe(false)
    expect(useMediaStore.getState().playback.isMuted).toBe(false)

    useMediaStore.getState().toggleLivePlaybackPlaying()
    expect(useMediaStore.getState().livePlayback.isPlaying).toBe(false)
    expect(useMediaStore.getState().playback.isPlaying).toBe(false)

    useMediaStore.getState().toggleLivePlaybackLooping()
    expect(useMediaStore.getState().livePlayback.isLooping).toBe(false)
    expect(useMediaStore.getState().playback.isLooping).toBe(false)
  })
})

describe('resolveProgramAudioMuteFlags (CLN-16)', () => {
  it('assigns single audio owner across external windows, multichannel routing, and single-screen fallback', () => {
    expect(
      resolveProgramAudioMuteFlags({
        openOutputWindows: { audience: false, stage: false, stream: false },
        audioRoutingEnabled: false
      })
    ).toEqual({ muteLiveMonitor: false, muteAudience: true, muteStream: true })

    expect(
      resolveProgramAudioMuteFlags({
        openOutputWindows: { audience: true, stage: true, stream: true },
        audioRoutingEnabled: false,
        streamBackgroundMode: 'theme'
      })
    ).toEqual({ muteLiveMonitor: true, muteAudience: false, muteStream: true })

    expect(
      resolveProgramAudioMuteFlags({
        openOutputWindows: { audience: false, stage: false, stream: true },
        audioRoutingEnabled: false,
        streamBackgroundMode: 'theme'
      })
    ).toEqual({ muteLiveMonitor: true, muteAudience: true, muteStream: false })

    expect(
      resolveProgramAudioMuteFlags({
        openOutputWindows: { audience: false, stage: false, stream: true },
        audioRoutingEnabled: false,
        streamBackgroundMode: 'transparent'
      })
    ).toEqual({ muteLiveMonitor: false, muteAudience: true, muteStream: true })

    expect(
      resolveProgramAudioMuteFlags({
        openOutputWindows: { audience: true, stage: false, stream: false },
        audioRoutingEnabled: true
      })
    ).toEqual({ muteLiveMonitor: false, muteAudience: true, muteStream: true })
  })
})
