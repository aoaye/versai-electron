import {
  ASPECT_FAMILY_DIMENSIONS,
  DISPLAY_ASPECT_FAMILIES,
  createBlankDisplayTemplate,
  materializeVariant,
  resolveAvailableBox,
  resolvePaginationAuthority,
  resolveSharedPageCounts,
  resolveVariant,
  validateTemplateAgainstOutputs,
  type DisplayAspectFamily,
  type DisplayTemplate,
  type DisplayTemplateVariant
} from '../../../src/shared/displayTemplates'

function withPolicy(
  template: DisplayTemplate,
  policy: DisplayTemplate['aspectPolicy']
): DisplayTemplate {
  return { ...template, aspectPolicy: policy }
}

function portraitVariant(seed: string): DisplayTemplateVariant {
  return {
    id: `var-portrait-${seed}`,
    name: 'Portrait',
    target: { family: 'portrait' },
    regionOverrides: [
      {
        id: 'body',
        y: 10,
        h: 70,
        preferredSizePt: 36
      }
    ]
  }
}

describe('resolveVariant (VRS-159)', () => {
  const families = DISPLAY_ASPECT_FAMILIES.filter(
    (f): f is Exclude<DisplayAspectFamily, 'custom'> => f !== 'custom'
  )

  it('covers exact, inherited, scale, crop, letterbox, and variant-required for all named families', () => {
    for (const family of families) {
      const dims = ASPECT_FAMILY_DIMENSIONS[family]
      const base = createBlankDisplayTemplate(`base-${family}`)
      // Base is 16:9 by default
      expect(base.referenceWidth / base.referenceHeight).toBeCloseTo(16 / 9, 2)

      // Exact: dedicated variant
      const withExact: DisplayTemplate = {
        ...base,
        variants: [
          {
            id: `exact-${family}`,
            target: { family },
            regionOverrides: [{ id: base.regions[0]!.id, preferredSizePt: 40 }]
          }
        ]
      }
      const exact = resolveVariant({
        template: withExact,
        outputWidth: dims.width,
        outputHeight: dims.height
      })
      expect(exact.kind).toBe('exact')
      expect(exact.variantId).toBe(`exact-${family}`)
      expect(exact.template.regions[0]!.preferredSizePt).toBe(40)

      // Inherited: output matches base 16:9 and no variant needed
      if (family === '16:9') {
        const inherited = resolveVariant({
          template: base,
          outputWidth: 1920,
          outputHeight: 1080
        })
        expect(inherited.kind).toBe('inherited')
        expect(inherited.fitMode).toBe('none')
      }

      // Scale / letterbox / crop when no variant for non-base family
      if (family !== '16:9') {
        for (const policy of ['scale', 'letterbox', 'crop'] as const) {
          const resolved = resolveVariant({
            template: withPolicy(base, policy),
            outputWidth: dims.width,
            outputHeight: dims.height
          })
          expect(resolved.kind).toBe(policy)
          expect(resolved.fitMode).toBe(policy)
          expect(resolved.variantId).toBeNull()
        }

        const required = resolveVariant({
          template: withPolicy(base, 'variant-required'),
          outputWidth: dims.width,
          outputHeight: dims.height
        })
        expect(required.kind).toBe('variant-required-fallback')
        expect(required.diagnostics.some((d) => d.code === 'variant_required_missing')).toBe(true)
        expect(required.template.id).toBe(base.id)
      }
    }
  })

  it('resolves custom dimensions with exact variant or policy fallback', () => {
    const base = createBlankDisplayTemplate('custom-base')
    const customTarget = { family: 'custom' as const, width: 3840, height: 1000 }
    const withVariant: DisplayTemplate = {
      ...base,
      variants: [
        {
          id: 'led-wall',
          target: customTarget,
          regionOverrides: [{ id: base.regions[0]!.id, x: 2, w: 96 }]
        }
      ]
    }
    const exact = resolveVariant({
      template: withVariant,
      outputWidth: 3840,
      outputHeight: 1000,
      declaredTarget: customTarget
    })
    expect(exact.kind).toBe('exact')
    expect(exact.template.regions[0]!.x).toBe(2)

    const missing = resolveVariant({
      template: withPolicy(base, 'letterbox'),
      outputWidth: 3840,
      outputHeight: 1000,
      declaredTarget: customTarget
    })
    expect(missing.kind).toBe('letterbox')
  })

  it('propagates base edits into inheriting variants but keeps explicit overrides', () => {
    const base = createBlankDisplayTemplate('inherit-base')
    const bodyId = base.regions[0]!.id
    const template: DisplayTemplate = {
      ...base,
      regions: base.regions.map((region) =>
        region.id === bodyId ? { ...region, preferredSizePt: 48, x: 5 } : region
      ),
      variants: [portraitVariant('1')]
    }
    // Fix portrait override region id to match blank body id
    template.variants![0] = {
      ...template.variants![0]!,
      regionOverrides: [
        {
          id: bodyId,
          y: 10,
          h: 70,
          preferredSizePt: 36
        }
      ]
    }

    const materialized = materializeVariant(template, template.variants![0])
    expect(materialized.regions[0]!.preferredSizePt).toBe(36) // override wins
    expect(materialized.regions[0]!.x).toBe(5) // inherited from base
    expect(materialized.regions[0]!.y).toBe(10) // override

    // Change base x — rematerialize picks it up; preferredSizePt stays overridden
    const updatedBase: DisplayTemplate = {
      ...template,
      regions: template.regions.map((region) =>
        region.id === bodyId ? { ...region, x: 12, preferredSizePt: 64 } : region
      )
    }
    const rematerialized = materializeVariant(updatedBase, updatedBase.variants![0])
    expect(rematerialized.regions[0]!.x).toBe(12)
    expect(rematerialized.regions[0]!.preferredSizePt).toBe(36)
  })

  it('does not inherit from declared family alone when pixel dimensions differ', () => {
    const base = createBlankDisplayTemplate('declared-skip')
    expect(base.referenceWidth / base.referenceHeight).toBeCloseTo(16 / 9, 2)

    for (const policy of ['scale', 'letterbox', 'crop'] as const) {
      const resolved = resolveVariant({
        template: withPolicy(base, policy),
        // Portrait pixels, but declared target claims the base 16:9 family.
        outputWidth: 1080,
        outputHeight: 1920,
        declaredTarget: { family: '16:9' }
      })
      expect(resolved.kind).toBe(policy)
      expect(resolved.fitMode).toBe(policy)
      expect(resolved.variantId).toBeNull()
    }

    const required = resolveVariant({
      template: withPolicy(base, 'variant-required'),
      outputWidth: 1080,
      outputHeight: 1920,
      declaredTarget: { family: '16:9' }
    })
    expect(required.kind).toBe('variant-required-fallback')
    expect(required.diagnostics.some((d) => d.code === 'variant_required_missing')).toBe(true)
    expect(required.fitMode).toBe('scale')
  })

  it('still inherits when declared family and actual pixels both match base aspect', () => {
    const base = createBlankDisplayTemplate('declared-match')
    const inherited = resolveVariant({
      template: base,
      outputWidth: 1280,
      outputHeight: 720,
      declaredTarget: { family: '16:9' }
    })
    expect(inherited.kind).toBe('inherited')
    expect(inherited.fitMode).toBe('none')
  })
})

describe('AvailableBox + pagination authority (VRS-159)', () => {
  it('subtracts safe area, region geometry, border, and padding', () => {
    const template = createBlankDisplayTemplate('box')
    const body = template.regions[0]!
    const withSafe: DisplayTemplate = {
      ...template,
      safeArea: { top: 5, right: 5, bottom: 5, left: 5 },
      regions: [
        {
          ...body,
          x: 10,
          y: 10,
          w: 80,
          h: 80,
          padding: { top: 10, right: 10, bottom: 10, left: 10 },
          boxStyle: { borderWidth: 4 }
        }
      ]
    }
    const box = resolveAvailableBox({
      template: withSafe,
      regionId: body.id,
      outputWidth: 1920,
      outputHeight: 1080,
      fitMode: 'none'
    })
    expect(box).not.toBeNull()
    expect(box!.width).toBeGreaterThan(0)
    expect(box!.height).toBeGreaterThan(0)
    // Content must sit inside the safe usable area
    expect(box!.x).toBeGreaterThanOrEqual((5 / 100) * 1920 - 0.5)
    expect(box!.y).toBeGreaterThanOrEqual((5 / 100) * 1080 - 0.5)
    // Smaller than full region due to padding + border
    expect(box!.width).toBeLessThan((80 / 100) * 1920)
  })

  it('defaults pagination authority to audience and keeps shared page counts', () => {
    expect(resolvePaginationAuthority(undefined)).toBe('audience')
    expect(resolvePaginationAuthority({ defaults: {} })).toBe('audience')
    expect(resolvePaginationAuthority({ defaults: {}, paginationAuthority: 'stage' })).toBe('stage')

    const shared = resolveSharedPageCounts({
      authorityPageCount: 3,
      authorityId: 'audience',
      outputs: ['audience', 'stage', 'stream'],
      fitsAtMinimum: { stage: false, stream: true }
    })
    expect(shared.pageCounts.audience).toBe(3)
    expect(shared.pageCounts.stage).toBe(3)
    expect(shared.pageCounts.stream).toBe(3)
    expect(shared.warnings).toHaveLength(1)
    expect(shared.warnings[0]!.code).toBe('non_authority_overflow')
    expect(shared.warnings[0]!.outputId).toBe('stage')
  })

  it('integration: Audience, Stage, and Stream share page count for one cue', () => {
    const template = createBlankDisplayTemplate('multi')
    const validation = validateTemplateAgainstOutputs({
      template,
      assignments: { defaults: {}, paginationAuthority: 'audience' },
      authorityPageCount: 4,
      fitsAtMinimum: { stage: false, stream: false },
      outputs: [
        { outputId: 'audience', width: 1920, height: 1080 },
        { outputId: 'stage', width: 1280, height: 800 },
        { outputId: 'stream', width: 1920, height: 1080 }
      ]
    })
    expect(validation.pageCounts).toEqual({
      audience: 4,
      stage: 4,
      stream: 4
    })
    expect(validation.diagnostics.filter((d) => d.code === 'non_authority_overflow')).toHaveLength(
      2
    )
  })

  it('invalid/missing variant assignments load with deterministic fallback diagnostics', () => {
    const template = withPolicy(createBlankDisplayTemplate('req'), 'variant-required')
    const validation = validateTemplateAgainstOutputs({
      template,
      outputs: [
        { outputId: 'audience', width: 1920, height: 1080 },
        { outputId: 'stage', width: 1080, height: 1920 }
      ]
    })
    const stage = validation.results.find((r) => r.outputId === 'stage')!
    expect(stage.resolution.kind).toBe('variant-required-fallback')
    expect(validation.diagnostics.some((d) => d.code === 'variant_required_missing')).toBe(true)
    expect(validation.diagnostics.some((d) => d.code === 'missing_variant_assignment')).toBe(true)
  })
})
