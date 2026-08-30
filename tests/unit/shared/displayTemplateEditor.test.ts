import {
  applyDisplayTemplateCommand,
  beginDisplayTemplateTransaction,
  BUILTIN_TEMPLATE_IDS,
  cloneBuiltinDisplayTemplate,
  commitDisplayTemplateTransaction,
  createBlankDisplayTemplate,
  createDisplayTemplateHistoryState,
  deleteDisplayTemplateWithReplacement,
  dispatchDisplayTemplateCommand,
  duplicateDisplayTemplate,
  exportDisplayTemplateJson,
  importDisplayTemplateJson,
  invertDisplayTemplateCommand,
  isDisplayTemplateHistoryDirty,
  regionContentBox,
  regionToTransform,
  regionsToHitTargets,
  rewireAssignments,
  saveDisplayTemplateRevision,
  transformToRegionPatch,
  undoDisplayTemplateHistory,
  updateDisplayTemplateTransaction,
  validateRegionGeometry,
  type DisplayTemplate,
  type DisplayTemplateAssignments
} from '../../../src/shared/displayTemplates'
import { defaultDisplayTemplateAssignments } from '../../../src/shared/displayTemplates'

function customTemplate(): DisplayTemplate {
  const blank = createBlankDisplayTemplate('test-blank')
  return blank
}

describe('display template region adapter', () => {
  it('round-trips region geometry through Transform', () => {
    const builtin = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)!
    const region = builtin.regions[0]!
    const transform = regionToTransform(region)
    expect(transform.rotation).toBeUndefined()
    const patch = transformToRegionPatch({ ...transform, x: 12, y: 14, w: 40, h: 20, rotation: 45 })
    expect(patch).toEqual({ x: 12, y: 14, w: 40, h: 20 })
    expect('rotation' in patch).toBe(false)
  })

  it('builds hit targets without rotation', () => {
    const builtin = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.stageConfidence)!
    const targets = regionsToHitTargets(builtin.regions)
    expect(targets.length).toBe(builtin.regions.length)
    expect(targets.every((target) => target.rotation === undefined)).toBe(true)
  })

  it('validates invalid geometry', () => {
    expect(validateRegionGeometry({ x: 0, y: 0, w: 0.5, h: 10 }).ok).toBe(false)
    expect(validateRegionGeometry({ x: 90, y: 0, w: 20, h: 10 }).ok).toBe(false)
    expect(validateRegionGeometry({ x: 5, y: 5, w: 40, h: 40 }).ok).toBe(true)
  })
})

describe('DisplayTemplateCommand history', () => {
  it('applies and inverts patchRegion', () => {
    const template = customTemplate()
    const region = template.regions[0]!
    const command = {
      type: 'patchRegion' as const,
      regionId: region.id,
      fields: { x: 22, preferredSizePt: 60 }
    }
    const next = applyDisplayTemplateCommand(template, command)
    expect(next.regions[0]!.x).toBe(22)
    expect(next.regions[0]!.preferredSizePt).toBe(60)
    expect(next.revision).toBe(template.revision + 1)
    const restored = applyDisplayTemplateCommand(
      next,
      invertDisplayTemplateCommand(command, template)
    )
    expect(restored.regions[0]!.x).toBe(region.x)
    expect(restored.regions[0]!.preferredSizePt).toBe(region.preferredSizePt)
  })

  it('batches gesture updates into one undo entry via transactions', () => {
    let state = createDisplayTemplateHistoryState(customTemplate())
    const regionId = state.template.regions[0]!.id
    state = beginDisplayTemplateTransaction(state)
    for (let i = 1; i <= 20; i += 1) {
      state = updateDisplayTemplateTransaction(state, {
        type: 'patchRegion',
        regionId,
        fields: { x: i }
      })
    }
    state = commitDisplayTemplateTransaction(state)
    expect(state.past.length).toBe(1)
    expect(state.template.regions[0]!.x).toBe(20)
    state = undoDisplayTemplateHistory(state)
    expect(state.template.regions[0]!.x).toBe(5)
  })

  it('tracks dirty until saveRevision', () => {
    let state = createDisplayTemplateHistoryState(customTemplate())
    expect(isDisplayTemplateHistoryDirty(state)).toBe(false)
    state = dispatchDisplayTemplateCommand(state, {
      type: 'patchMeta',
      fields: { name: 'Renamed' }
    })
    expect(isDisplayTemplateHistoryDirty(state)).toBe(true)
    state = saveDisplayTemplateRevision(state)
    expect(isDisplayTemplateHistoryDirty(state)).toBe(false)
  })
})

describe('display template library helpers', () => {
  it('duplicates built-ins as editable customs', () => {
    const builtin = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.lowerThird)!
    const copy = duplicateDisplayTemplate(builtin, 'dup-test')
    expect(copy.isBuiltIn).toBe(false)
    expect(copy.id).not.toBe(builtin.id)
    expect(copy.name).toContain('Copy')
  })

  it('rewires assignments on delete-with-replacement', () => {
    const custom = customTemplate()
    const templates = [
      cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)!,
      custom
    ]
    const assignments: DisplayTemplateAssignments = {
      defaults: { scripture: custom.id, song: BUILTIN_TEMPLATE_IDS.presentationFullscreen },
      byOutput: {
        stream: { scripture: custom.id }
      }
    }
    const result = deleteDisplayTemplateWithReplacement(
      templates,
      assignments,
      custom.id,
      BUILTIN_TEMPLATE_IDS.scriptureFullscreen
    )
    expect(result.templates.find((template) => template.id === custom.id)).toBeUndefined()
    expect(result.assignments.defaults.scripture).toBe(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)
    expect(result.assignments.byOutput?.stream?.scripture).toBe(
      BUILTIN_TEMPLATE_IDS.scriptureFullscreen
    )
  })

  it('rejects deleting built-ins', () => {
    expect(() =>
      deleteDisplayTemplateWithReplacement(
        [cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.lowerThird)!],
        defaultDisplayTemplateAssignments(),
        BUILTIN_TEMPLATE_IDS.lowerThird,
        BUILTIN_TEMPLATE_IDS.scriptureFullscreen
      )
    ).toThrow(/Built-in/)
  })

  it('imports compatible JSON as a custom template', () => {
    const source = createBlankDisplayTemplate('export-src')
    const json = exportDisplayTemplateJson(source)
    const result = importDisplayTemplateJson(json, 'import-test')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.template.isBuiltIn).toBe(false)
    expect(result.template.id).not.toBe(source.id)
  })

  it('rejects unsupported formatVersion on import', () => {
    const result = importDisplayTemplateJson(
      JSON.stringify({ id: 'x', formatVersion: 99, regions: [] })
    )
    expect(result.ok).toBe(false)
  })

  it('rewireAssignments preserves unrelated cells', () => {
    const assignments = rewireAssignments(
      {
        defaults: { song: 'a', scripture: 'b' },
        byOutput: { audience: { song: 'a' } }
      },
      'a',
      'z'
    )
    expect(assignments.defaults.song).toBe('z')
    expect(assignments.defaults.scripture).toBe('b')
    expect(assignments.byOutput?.audience?.song).toBe('z')
  })
})

describe('compositor region style parity', () => {
  it('regionContentBox matches stored geometry for identical regions', () => {
    const template = cloneBuiltinDisplayTemplate(BUILTIN_TEMPLATE_IDS.scriptureFullscreen)!
    const body = template.regions.find((region) => region.role === 'body')!
    const box = regionContentBox(body)
    expect(box.left).toBeCloseTo(body.x + (body.w * body.padding.left) / 100)
    expect(box.width).toBeCloseTo((body.w * (100 - body.padding.left - body.padding.right)) / 100)
    const afterPointer = { ...body, ...transformToRegionPatch({ x: 8, y: 30, w: 84, h: 50 }) }
    const afterInspector = { ...body, x: 8, y: 30, w: 84, h: 50 }
    expect(regionContentBox(afterPointer)).toEqual(regionContentBox(afterInspector))
  })
})
