import {
  BUILTIN_DISPLAY_TEMPLATES,
  BUILTIN_TEMPLATE_IDS,
  DISPLAY_TEMPLATE_FORMAT_VERSION,
  checkDisplayTemplateCompatibility,
  migrateLegacyDisplaySettings,
  normaliseDisplayTemplates,
  resolveDisplayTemplate,
  resolveContentTypeForCue,
  cloneBuiltinDisplayTemplate
} from '../../../src/shared/displayTemplates'

describe('displayTemplates', () => {
  it('ships five built-ins with stable ids and format version', () => {
    expect(BUILTIN_DISPLAY_TEMPLATES).toHaveLength(5)
    const ids = BUILTIN_DISPLAY_TEMPLATES.map((t) => t.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        BUILTIN_TEMPLATE_IDS.scriptureFullscreen,
        BUILTIN_TEMPLATE_IDS.scriptureLowerThird,
        BUILTIN_TEMPLATE_IDS.presentationFullscreen,
        BUILTIN_TEMPLATE_IDS.lowerThird,
        BUILTIN_TEMPLATE_IDS.stageConfidence
      ])
    )
    for (const t of BUILTIN_DISPLAY_TEMPLATES) {
      expect(t.formatVersion).toBe(DISPLAY_TEMPLATE_FORMAT_VERSION)
      expect(t.isBuiltIn).toBe(true)
      expect(t.splitRules).toEqual({})
    }
  })

  it('rejects unsupported format versions with a typed compatibility result', () => {
    const result = checkDisplayTemplateCompatibility({
      id: 'x',
      formatVersion: 99,
      regions: []
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.code).toBe('unsupported_version')
    }
  })

  it('migrates scriptureLayout fullscreen and lower-third to matching built-ins', () => {
    const full = migrateLegacyDisplaySettings({ scriptureLayout: 'fullscreen' })
    expect(full.displayTemplateAssignments.defaults.scripture).toBe(
      BUILTIN_TEMPLATE_IDS.scriptureFullscreen
    )
    const lower = migrateLegacyDisplaySettings({ scriptureLayout: 'lower-third' })
    expect(lower.displayTemplateAssignments.defaults.scripture).toBe(
      BUILTIN_TEMPLATE_IDS.scriptureLowerThird
    )
  })

  it('persistPatch uses clearKeys so legacy fields survive IPC structured-clone', () => {
    const result = migrateLegacyDisplaySettings({
      scriptureLayout: 'lower-third',
      scriptureFont: 'serif',
      scriptureBackground: 'black',
      scriptureBackgroundCustomColor: '#000'
    })
    expect(result.didMigrate).toBe(true)
    expect(result.persistPatch.clearKeys).toEqual([
      'scriptureLayout',
      'scriptureFont',
      'scriptureBackground',
      'scriptureBackgroundCustomColor'
    ])
    expect('scriptureLayout' in result.persistPatch).toBe(false)
  })

  it('resolves authored ProjectSlide.layout lower-third to the lower-third built-in', () => {
    const templates = normaliseDisplayTemplates(undefined)
    const template = resolveDisplayTemplate({
      templates,
      assignments: {
        defaults: { presentation: BUILTIN_TEMPLATE_IDS.presentationFullscreen }
      },
      outputId: 'audience',
      slide: { id: 's', text: 'Banner', layout: 'lower-third' }
    })
    expect(template.id).toBe(BUILTIN_TEMPLATE_IDS.lowerThird)
  })

  it('migrates OutputProfile.margins: 8 into body-region padding', () => {
    const result = migrateLegacyDisplaySettings({
      outputs: {
        audience: {
          id: 'audience',
          layout: 'full',
          backgroundMode: 'theme',
          margins: 8
        }
      }
    })
    const assignedId = result.displayTemplateAssignments.byOutput?.audience?.presentation
    expect(assignedId).toBeTruthy()
    const template = result.displayTemplates.find((t) => t.id === assignedId)
    expect(template).toBeTruthy()
    const body = template!.regions.find((r) => r.role === 'body')!
    expect(body.padding).toEqual({ top: 8, right: 8, bottom: 8, left: 8 })
  })

  it('normalise keeps built-ins and drops unsupported versions', () => {
    const list = normaliseDisplayTemplates([
      { id: 'bad', formatVersion: 99, regions: [], name: 'bad' } as never,
      {
        id: 'custom-ok',
        name: 'Custom',
        formatVersion: DISPLAY_TEMPLATE_FORMAT_VERSION,
        isBuiltIn: false,
        revision: 1,
        referenceWidth: 1920,
        referenceHeight: 1080,
        aspectPolicy: 'scale',
        safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
        regions: [],
        background: { mode: 'theme' },
        splitRules: { maxWords: 40 }
      }
    ])
    expect(list.find((t) => t.id === 'bad')).toBeUndefined()
    const custom = list.find((t) => t.id === 'custom-ok')
    expect(custom?.splitRules.maxWords).toBe(40)
    expect(list.filter((t) => t.isBuiltIn)).toHaveLength(5)
  })

  it('resolveDisplayTemplate returns the assigned template for scripture', () => {
    const templates = normaliseDisplayTemplates(undefined)
    const template = resolveDisplayTemplate({
      templates,
      assignments: {
        defaults: { scripture: BUILTIN_TEMPLATE_IDS.scriptureLowerThird }
      },
      outputId: 'audience',
      slide: { id: 's', text: 'x', contentKind: 'scripture' }
    })
    expect(template.id).toBe(BUILTIN_TEMPLATE_IDS.scriptureLowerThird)
  })

  it('prefers explicit contentType over presentation fallback for song/media/other', () => {
    const templates = normaliseDisplayTemplates(undefined)
    const assignments = {
      defaults: {
        song: BUILTIN_TEMPLATE_IDS.lowerThird,
        presentation: BUILTIN_TEMPLATE_IDS.presentationFullscreen,
        media: BUILTIN_TEMPLATE_IDS.stageConfidence,
        other: BUILTIN_TEMPLATE_IDS.scriptureLowerThird
      }
    }
    expect(
      resolveDisplayTemplate({
        templates,
        assignments,
        outputId: 'audience',
        slide: { id: 's', text: 'lyrics' },
        contentType: 'song'
      }).id
    ).toBe(BUILTIN_TEMPLATE_IDS.lowerThird)
    expect(
      resolveDisplayTemplate({
        templates,
        assignments,
        outputId: 'audience',
        slide: { id: 's', text: 'overlay' },
        contentType: 'media'
      }).id
    ).toBe(BUILTIN_TEMPLATE_IDS.stageConfidence)
    expect(
      resolveDisplayTemplate({
        templates,
        assignments,
        outputId: 'audience',
        slide: { id: 's', text: 'note' },
        contentType: 'other'
      }).id
    ).toBe(BUILTIN_TEMPLATE_IDS.scriptureLowerThird)
  })

  it('resolveContentTypeForCue prefers item type, then slide stamp, then fallback', () => {
    expect(
      resolveContentTypeForCue({
        itemType: 'media',
        slide: { id: 's', text: 'x', generatedContentType: 'song' }
      })
    ).toBe('media')
    expect(
      resolveContentTypeForCue({
        itemType: undefined,
        slide: { id: 's', text: 'lyrics', generatedContentType: 'song' }
      })
    ).toBe('song')
    expect(resolveContentTypeForCue({ slide: { id: 's', text: 'plain' } })).toBe('presentation')
    expect(
      resolveContentTypeForCue({
        itemType: 'song',
        slide: { id: 's', text: 'x', contentKind: 'scripture' }
      })
    ).toBe('scripture')
  })

  it('scripture slide wins over mismatched explicit contentType', () => {
    const templates = normaliseDisplayTemplates(undefined)
    const template = resolveDisplayTemplate({
      templates,
      assignments: {
        defaults: {
          song: BUILTIN_TEMPLATE_IDS.lowerThird,
          scripture: BUILTIN_TEMPLATE_IDS.scriptureFullscreen
        }
      },
      outputId: 'audience',
      slide: { id: 's', text: 'x', contentKind: 'scripture' },
      contentType: 'song'
    })
    expect(template.id).toBe(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)
  })

  it('splitRules are persisted on templates and not read by resolve', () => {
    const custom = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.presentationFullscreen)!
    custom.id = 'with-split'
    custom.isBuiltIn = false
    custom.splitRules = { maxCharacters: 120, maxWords: 30, maxLines: 4, linesPerSlide: 2 }
    const templates = normaliseDisplayTemplates([custom])
    const found = templates.find((t) => t.id === 'with-split')!
    expect(found.splitRules).toEqual({
      maxCharacters: 120,
      maxWords: 30,
      maxLines: 4,
      linesPerSlide: 2
    })
    // resolve only selects by id — it does not interpret splitRules (VRS-124)
    const resolved = resolveDisplayTemplate({
      templates,
      assignments: { defaults: { presentation: 'with-split' } },
      outputId: 'audience',
      contentType: 'presentation'
    })
    expect(resolved.splitRules.maxCharacters).toBe(120)
  })
})
