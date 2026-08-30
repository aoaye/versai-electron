import {
  buildAudiencePayload,
  buildStagePayload,
  buildStreamPayload,
  type OutputSnapshot
} from '../../../src/renderer/src/utils/outputPayloads'
import {
  BUILTIN_TEMPLATE_IDS,
  normaliseDisplayTemplates,
  defaultDisplayTemplateAssignments
} from '../../../src/shared/displayTemplates'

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
  liveSlides: [{ id: 'scripture-KJV-43-3-16', text: 'John 3:16', contentKind: 'scripture' }],
  isTimerActive: true,
  countdownTimeLeft: 12,
  defaultTransition: 'fade',
  defaultTransitionDuration: 300,
  scriptureVerseLayout: 'per-verse',
  churchLogoPath: '/logo.png',
  defaultPresentationFont: 'sans',
  displayTemplates: normaliseDisplayTemplates(undefined),
  displayTemplateAssignments: defaultDisplayTemplateAssignments(),
  currentTime: new Date('2026-08-17T12:00:00.000Z')
}

describe('output payload builders', () => {
  it('marks scripture by contentKind on the active slide', () => {
    const scriptureSnapshot = {
      ...snapshot,
      liveSlideId: 'custom-slide',
      liveSlides: [{ id: 'custom-slide', text: 'John 3:16', contentKind: 'scripture' as const }]
    }
    expect(buildAudiencePayload(scriptureSnapshot).isLiveScripture).toBe(true)
    expect(buildAudiencePayload({ ...snapshot, liveSlideId: 'song-1-1' }).isLiveScripture).toBe(
      false
    )
  })

  it('audience payload includes transition, profile, and resolved template', () => {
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
        'scriptureVerseLayout',
        'template',
        'translationDisplay'
      ].sort()
    )
    expect(payload.profile).toEqual({
      id: 'audience',
      backgroundMode: 'theme',
      translationDisplay: 'primary'
    })
    expect(payload.template.id).toBe(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)
    expect(payload.activeLiveSlide?.text).toBe('John 3:16')
    expect(payload.defaultTransition).toBe('fade')
    expect(payload).not.toHaveProperty('currentTime')
  })

  it('stage and stream receive the same template as audience when no override is set', () => {
    const assignments = defaultDisplayTemplateAssignments()
    // Force identical scripture assignment with no per-output override
    assignments.byOutput = {}
    const snap: OutputSnapshot = {
      ...snapshot,
      displayTemplateAssignments: assignments
    }
    const audience = buildAudiencePayload(snap)
    const stage = buildStagePayload(snap)
    const stream = buildStreamPayload(snap)
    expect(stage.template.id).toBe(audience.template.id)
    expect(stream.template.id).toBe(audience.template.id)
  })

  it('stage payload includes currentTime and omits liveBackgroundMedia and transition defaults', () => {
    const payload = buildStagePayload(snapshot)
    expect(payload.currentTime).toEqual(snapshot.currentTime)
    expect(payload).not.toHaveProperty('liveBackgroundMedia')
    expect(payload).not.toHaveProperty('defaultTransition')
    expect(payload.translationDisplay).toBe('primary')
    expect(payload.profile).toEqual({
      id: 'stage',
      backgroundMode: 'black',
      translationDisplay: 'primary'
    })
    expect(payload.template).toBeDefined()
  })

  it('stream payload includes liveBackgroundMedia and the default stream profile', () => {
    const payload = buildStreamPayload(snapshot)
    expect(payload.liveBackgroundMedia).toBe('/media/bg.mp4')
    expect(payload).not.toHaveProperty('defaultTransition')
    expect(payload).not.toHaveProperty('currentTime')
    expect(payload.translationDisplay).toBe('primary')
    expect(payload.profile).toEqual({
      id: 'stream',
      backgroundMode: 'black',
      translationDisplay: 'primary'
    })
  })

  it('resolves translation display from profile and secondary availability', () => {
    const withOutputs: OutputSnapshot = {
      ...snapshot,
      secondaryTranslationId: null,
      outputs: {
        audience: {
          id: 'audience',
          backgroundMode: 'black',
          translationDisplay: 'both'
        },
        stage: {
          id: 'stage',
          backgroundMode: 'theme',
          translationDisplay: 'secondary'
        },
        stream: {
          id: 'stream',
          backgroundMode: 'chroma',
          translationDisplay: 'both'
        }
      }
    }
    expect(buildAudiencePayload(withOutputs).translationDisplay).toBe('primary')
    expect(buildStagePayload(withOutputs).translationDisplay).toBe('primary')
    expect(buildStreamPayload(withOutputs).translationDisplay).toBe('primary')

    const dual: OutputSnapshot = { ...withOutputs, secondaryTranslationId: 'ESV' }
    expect(buildAudiencePayload(dual).translationDisplay).toBe('both')
    expect(buildStagePayload(dual).translationDisplay).toBe('secondary')
    expect(buildStreamPayload(dual).translationDisplay).toBe('both')
  })

  it('uses configured profiles when outputs is set', () => {
    const withOutputs: OutputSnapshot = {
      ...snapshot,
      outputs: {
        audience: { id: 'audience', backgroundMode: 'black' },
        stage: { id: 'stage', backgroundMode: 'theme' },
        stream: { id: 'stream', backgroundMode: 'chroma' }
      }
    }
    expect(buildAudiencePayload(withOutputs).profile.backgroundMode).toBe('black')
    expect(buildStagePayload(withOutputs).profile.backgroundMode).toBe('theme')
    expect(buildStreamPayload(withOutputs).profile.backgroundMode).toBe('chroma')
  })
})
