import {
  STAGE_CHORD_WIDGET_DEFERRED_TO,
  STAGE_MULTI_PROFILE_CAPABILITY,
  STAGE_WIDGET_TYPES,
  buildStageWidgetDataMap,
  createLegacyStageConfidenceProfile,
  defaultStageProfileLibrary,
  duplicateStageProfile,
  exportStageProfileJson,
  importStageProfileJson,
  isMultiProfileActivationAllowed,
  listBuiltinStageProfiles,
  migrateStageProfiles,
  normaliseStageProfileLibrary,
  selectCountdown,
  selectCurrentSlide,
  selectNextSection,
  selectNextSlide,
  selectOperatorMessage,
  selectScriptureReference,
  selectServiceElapsed,
  selectSpeakerNotes,
  selectWallClock,
  validateStageProfile,
  type StageSelectorContext
} from '../../src/shared/stageProfiles'
import type { ProjectSlide } from '../../src/shared/types'
import { BUILTIN_DISPLAY_TEMPLATES } from '../../src/shared/displayTemplates'

describe('VRS-176 stage profiles', () => {
  it('reserves the multi-profile capability key without plan-name branching', () => {
    expect(STAGE_MULTI_PROFILE_CAPABILITY).toBe('outputs.stage.multiProfile')
    expect(isMultiProfileActivationAllowed(false)).toBe(false)
    expect(isMultiProfileActivationAllowed(true)).toBe(true)
  })

  it('registers the musician chords widget (VRS-183)', () => {
    expect(STAGE_WIDGET_TYPES.includes('chords')).toBe(true)
    expect(STAGE_CHORD_WIDGET_DEFERRED_TO).toBe('VRS-183')
  })

  it('migrates missing settings into Stage Confidence default', () => {
    const { library, didMigrate } = migrateStageProfiles(undefined)
    expect(didMigrate).toBe(true)
    expect(library.activeProfileId).toBe('builtin:stage-confidence')
    const active = library.profiles.find((p) => p.id === library.activeProfileId)!
    expect(active.widgets.map((w) => w.type).sort()).toEqual(
      ['countdown', 'current_slide', 'operator_message', 'wall_clock'].sort()
    )
    expect(active.background).toEqual({ mode: 'black' })
  })

  it('lists worship-leader, speaker, and production presets', () => {
    const ids = listBuiltinStageProfiles().map((p) => p.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'builtin:stage-confidence',
        'builtin:worship-leader',
        'builtin:speaker',
        'builtin:production'
      ])
    )
    for (const profile of listBuiltinStageProfiles()) {
      expect(profile.widgets.some((w) => w.type === 'chords')).toBe(false)
    }
  })

  it('duplicates and round-trips export/import without mutating Audience templates', () => {
    const beforeTemplates = JSON.stringify(BUILTIN_DISPLAY_TEMPLATES)
    const source = createLegacyStageConfidenceProfile()
    const copy = duplicateStageProfile(source, 'test-dup')
    expect(copy.isBuiltIn).toBe(false)
    expect(copy.id).not.toBe(source.id)
    const json = exportStageProfileJson(copy)
    const imported = importStageProfileJson(json, 'test-import')
    expect(imported.ok).toBe(true)
    if (imported.ok) {
      expect(imported.profile.isBuiltIn).toBe(false)
      expect(validateStageProfile(imported.profile).ok).toBe(true)
    }
    expect(JSON.stringify(BUILTIN_DISPLAY_TEMPLATES)).toBe(beforeTemplates)
  })

  it('normalises a broken library back to a valid active profile', () => {
    const library = normaliseStageProfileLibrary({
      formatVersion: 1,
      activeProfileId: 'missing',
      profiles: []
    })
    expect(library.profiles.length).toBeGreaterThan(0)
    expect(library.profiles.some((p) => p.id === library.activeProfileId)).toBe(true)
  })
})

describe('VRS-176 widget selectors', () => {
  const slides: ProjectSlide[] = [
    {
      id: 'a',
      text: 'Line A',
      roleContent: { body: 'Line A', section: 'Verse 1' }
    },
    {
      id: 'b',
      text: 'Line B',
      roleContent: { body: 'Line B', section: 'Verse 1' }
    },
    {
      id: 'c',
      text: 'Line C',
      roleContent: { body: 'Line C', section: 'Chorus' }
    }
  ]

  const base: StageSelectorContext = {
    liveSlideId: 'a',
    liveSlides: slides,
    currentTime: new Date('2026-09-01T12:00:00.000Z'),
    isTimerActive: false
  }

  it('resolves current and next slide via stable slide ids', () => {
    expect(selectCurrentSlide(base)).toEqual({ status: 'live', value: 'Line A' })
    expect(selectNextSlide(base)).toEqual({ status: 'live', value: 'Line B' })
    expect(selectNextSlide({ ...base, liveSlideId: 'c' })).toEqual({ status: 'empty' })
  })

  it('resolves next section from LyricTrackingDocument occurrence links', () => {
    const doc = {
      version: 1 as const,
      songId: 'song-1',
      sourceRevision: 'rev',
      sectionDefinitions: [],
      occurrences: [],
      slides: [],
      linesById: {},
      slidesById: {
        a: {
          slideId: 'a',
          occurrenceId: 'occ-1',
          lineIds: []
        }
      },
      definitionsById: {},
      occurrencesById: {
        'occ-1': {
          id: 'occ-1',
          definitionId: 'def-1',
          parseIndex: 0,
          occurrenceIndex: 0,
          type: 'verse' as const,
          label: 'Verse 1',
          nextOccurrenceId: 'occ-2'
        },
        'occ-2': {
          id: 'occ-2',
          definitionId: 'def-2',
          parseIndex: 1,
          occurrenceIndex: 0,
          type: 'chorus' as const,
          label: 'Chorus'
        }
      }
    }
    expect(selectNextSection({ ...base, lyricTracking: doc })).toEqual({
      status: 'live',
      value: 'Chorus'
    })
    expect(
      selectNextSection({
        ...base,
        lyricTracking: {
          ...doc,
          occurrencesById: {
            ...doc.occurrencesById,
            'occ-1': { ...doc.occurrencesById['occ-1'], nextOccurrenceId: 'missing' }
          }
        }
      })
    ).toEqual({
      status: 'stale',
      value: '',
      reason: 'Next occurrence id missing from document'
    })
  })

  it('resolves next section from structured roleContent when tracking doc absent', () => {
    expect(selectNextSection(base)).toEqual({ status: 'live', value: 'Chorus' })
    expect(selectNextSection({ ...base, liveSlideId: 'c' })).toEqual({ status: 'empty' })
  })

  it('covers notes, clocks, countdown, message, and scripture empty/live paths', () => {
    expect(selectSpeakerNotes(base)).toEqual({ status: 'empty' })
    expect(selectSpeakerNotes({ ...base, itemNotes: '  Speak clearly  ' })).toEqual({
      status: 'live',
      value: 'Speak clearly'
    })
    expect(selectWallClock(base).status).toBe('live')
    expect(selectServiceElapsed(base)).toEqual({ status: 'empty' })
    expect(selectServiceElapsed({ ...base, serviceElapsedMs: 65_000 })).toEqual({
      status: 'live',
      value: '1:05'
    })
    expect(selectCountdown(base)).toEqual({ status: 'empty' })
    expect(selectCountdown({ ...base, isTimerActive: true, countdownTimeLeft: 75 })).toEqual({
      status: 'live',
      value: '01:15'
    })
    expect(selectOperatorMessage(base)).toEqual({ status: 'empty' })
    expect(selectOperatorMessage({ ...base, operatorMessage: 'Go longer' })).toEqual({
      status: 'live',
      value: 'Go longer'
    })
    expect(selectScriptureReference(base)).toEqual({ status: 'empty' })
    expect(
      selectScriptureReference({
        ...base,
        liveSlides: [
          {
            id: 'a',
            text: 'In the beginning',
            contentKind: 'scripture',
            scripture: {
              arrangement: 'stacked',
              primary: { label: 'KJV', reference: 'John 1:1', text: 'In the beginning' }
            },
            roleContent: { reference: 'John 1:1', body: 'In the beginning' }
          }
        ]
      })
    ).toEqual({ status: 'live', value: 'John 1:1' })
  })

  it('builds widget data map for the default profile', () => {
    const profile = createLegacyStageConfidenceProfile()
    const map = buildStageWidgetDataMap(profile, {
      ...base,
      isTimerActive: true,
      countdownTimeLeft: 30
    })
    expect(Object.keys(map).length).toBe(profile.widgets.filter((w) => w.visible).length)
  })

  it('default library stays Core Free single-active', () => {
    const library = defaultStageProfileLibrary()
    expect(library.activeProfileId).toBe('builtin:stage-confidence')
    expect(library.profiles.filter((p) => p.id === library.activeProfileId)).toHaveLength(1)
  })
})
