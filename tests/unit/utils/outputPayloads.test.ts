import {
  buildAudiencePayload,
  buildStagePayload,
  buildStreamPayload,
  type OutputSnapshot
} from '../../../src/renderer/src/utils/outputPayloads'

const snapshot: OutputSnapshot = {
  isBlackout: false,
  isLogoOnly: false,
  isClear: false,
  liveOutputText: 'Hello live',
  liveBackgroundMedia: '/media/bg.mp4',
  playback: {
    isPlaying: true,
    currentTime: 1,
    duration: 10,
    isMuted: true,
    isLooping: true
  },
  liveSlideId: 'scripture-KJV-43-3-16',
  liveSlides: [{ id: 'scripture-KJV-43-3-16', text: 'John 3:16' }],
  isTimerActive: true,
  countdownTimeLeft: 12,
  defaultTransition: 'fade',
  defaultTransitionDuration: 300,
  scriptureBackground: 'black',
  scriptureBackgroundCustomColor: '#111',
  scriptureFont: 'serif',
  scriptureLayout: 'fullscreen',
  scriptureVerseLayout: 'per-verse',
  churchLogoPath: '/logo.png',
  defaultPresentationFont: 'sans',
  currentTime: new Date('2026-08-17T12:00:00.000Z')
}

describe('output payload builders', () => {
  it('marks scripture by the scripture- id prefix', () => {
    expect(buildAudiencePayload(snapshot).isLiveScripture).toBe(true)
    expect(buildAudiencePayload({ ...snapshot, liveSlideId: 'song-1-1' }).isLiveScripture).toBe(
      false
    )
  })

  it('audience payload includes transition + scripture styling and the default audience profile', () => {
    const payload = buildAudiencePayload(snapshot)
    expect(Object.keys(payload).sort()).toEqual(
      [
        'activeLiveSlide',
        'churchLogoPath',
        'countdownTimeLeft',
        'defaultPresentationFont',
        'defaultTransition',
        'defaultTransitionDuration',
        'isBlackout',
        'isClear',
        'isLiveScripture',
        'isLogoOnly',
        'isTimerActive',
        'liveBackgroundMedia',
        'liveOutputText',
        'playback',
        'profile',
        'scriptureBackground',
        'scriptureBackgroundCustomColor',
        'scriptureFont',
        'scriptureLayout',
        'scriptureVerseLayout'
      ].sort()
    )
    expect(payload.profile).toEqual({ id: 'audience', layout: 'full', backgroundMode: 'theme' })
    expect(payload.activeLiveSlide?.text).toBe('John 3:16')
    expect(payload.defaultTransition).toBe('fade')
    expect(payload).not.toHaveProperty('currentTime')
  })

  it('stage payload includes currentTime and omits liveBackgroundMedia and transition defaults', () => {
    const payload = buildStagePayload(snapshot)
    expect(payload.currentTime).toEqual(snapshot.currentTime)
    expect(payload).not.toHaveProperty('liveBackgroundMedia')
    expect(payload).not.toHaveProperty('defaultTransition')
    expect(payload.profile).toEqual({ id: 'stage', layout: 'full', backgroundMode: 'black' })
    expect(payload.scriptureFont).toBe('serif')
    expect(payload.scriptureLayout).toBe('fullscreen')
  })

  it('stream payload includes liveBackgroundMedia and the default stream profile', () => {
    const payload = buildStreamPayload(snapshot)
    expect(payload.liveBackgroundMedia).toBe('/media/bg.mp4')
    expect(payload).not.toHaveProperty('defaultTransition')
    expect(payload).not.toHaveProperty('currentTime')
    expect(payload.profile).toEqual({
      id: 'stream',
      layout: 'lower-third',
      backgroundMode: 'black'
    })
  })

  it('uses configured profiles when outputs is set', () => {
    const withOutputs: OutputSnapshot = {
      ...snapshot,
      outputs: {
        audience: { id: 'audience', layout: 'lower-third', backgroundMode: 'black' },
        stage: { id: 'stage', layout: 'full', backgroundMode: 'theme' },
        stream: { id: 'stream', layout: 'full', backgroundMode: 'chroma' }
      }
    }
    expect(buildAudiencePayload(withOutputs).profile.layout).toBe('lower-third')
    expect(buildStagePayload(withOutputs).profile.layout).toBe('full')
    expect(buildStreamPayload(withOutputs).profile.backgroundMode).toBe('chroma')
  })
})
