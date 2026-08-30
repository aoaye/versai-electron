import {
  applyCommand,
  buildBringToFrontCommand,
  buildGroupElementsCommand,
  buildGroupTransformCommand,
  buildRemoveUnlockedElementsCommand,
  buildSendToBackCommand,
  buildSetHiddenCommand,
  buildSetLockedCommand,
  buildUngroupElementsCommand,
  cloneElementsForDuplicate,
  createPasteCommand,
  DECK_CLIPBOARD_VERSION,
  imageBackgroundStyle,
  LEGACY_FLAT_GROUP,
  maxVisualBoundsDelta,
  MAX_GROUP_DEPTH,
  migrateNativeDeckDocument,
  projectNativeDeckForPresentation,
  relinkAsset,
  resolveDeckAsset,
  shapeElementStyle,
  shouldConsumeElementDeleteKey,
  type NativeDeckDocument,
  type NativeElement,
  type NativeSlide
} from '../../../src/shared/slideDocuments'
import type { ProjectSlide } from '../../../src/shared/types'

function baseSlide(elements: NativeElement[], groups?: NativeSlide['groups']): NativeSlide {
  return {
    id: 'slide-1',
    elements,
    ...(groups ? { groups } : {})
  }
}

function doc(slide: NativeSlide): NativeDeckDocument {
  return {
    schemaVersion: 2,
    referenceWidth: 1920,
    referenceHeight: 1080,
    slides: [slide]
  }
}

describe('VRS-157 shapes, media, layers, groups', () => {
  const shapeA: NativeElement = {
    id: 'a',
    kind: 'shape',
    shapeType: 'rect',
    transform: { x: 10, y: 10, w: 20, h: 20 },
    zIndex: 0,
    boxStyle: { backgroundColor: '#ff0000' }
  }
  const shapeB: NativeElement = {
    id: 'b',
    kind: 'shape',
    shapeType: 'ellipse',
    transform: { x: 40, y: 40, w: 20, h: 20 },
    zIndex: 1,
    boxStyle: { backgroundColor: '#00ff00' }
  }
  const imageEl: NativeElement = {
    id: 'img',
    kind: 'image',
    transform: { x: 0, y: 0, w: 50, h: 50 },
    zIndex: 2,
    asset: { kind: 'path', path: '/media/photo.jpg' },
    objectFit: 'cover',
    crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 },
    focalPoint: { x: 0.25, y: 0.75 }
  }
  const videoEl: NativeElement = {
    id: 'vid',
    kind: 'video',
    transform: { x: 5, y: 5, w: 40, h: 30 },
    zIndex: 3,
    asset: { kind: 'path', path: '/media/clip.mp4' },
    muted: true,
    loop: true,
    poster: { kind: 'path', path: '/media/poster.jpg' }
  }

  it('projects shape and video elements and omits hidden', () => {
    const slide = baseSlide([
      shapeA,
      { ...shapeB, hidden: true, name: 'hidden-ellipse' },
      imageEl,
      videoEl
    ])
    const projected = projectNativeDeckForPresentation(doc(slide))
    const types = projected[0]!.elements!.map((el) => el.type)
    expect(types).toEqual(['shape', 'image', 'video'])
    expect(projected[0]!.elements!.find((el) => el.type === 'shape')?.shapeType).toBe('rect')
    expect(projected[0]!.elements!.find((el) => el.type === 'video')?.videoPath).toBe(
      '/media/clip.mp4'
    )
    expect(projected[0]!.elements!.find((el) => el.type === 'image')?.objectFit).toBe('cover')
    expect(projected[0]!.elements!.find((el) => el.type === 'image')?.crop).toEqual(imageEl.crop)
  })

  it('resolves assets and preserves metadata on relink', () => {
    const ok = resolveDeckAsset({ kind: 'path', path: '/a.png' })
    expect(ok.status).toBe('ok')
    expect(ok.url).toContain('local-file://')

    const missing = resolveDeckAsset(
      { kind: 'path', path: '/gone.png' },
      {
        assetExists: () => false
      }
    )
    expect(missing.status).toBe('missing')
    expect(missing.path).toBe('/gone.png')

    const empty = resolveDeckAsset({ kind: 'path', path: '' })
    expect(empty.status).toBe('empty')

    const relinked = relinkAsset({ kind: 'path', path: '/old.png' }, '/new.png')
    expect(relinked).toEqual({ kind: 'path', path: '/new.png' })
  })

  it('shares image crop/fit styles between editor and output helpers', () => {
    const resolved = resolveDeckAsset(imageEl.asset)
    const style = imageBackgroundStyle({
      objectFit: imageEl.objectFit,
      crop: imageEl.crop,
      focalPoint: imageEl.focalPoint,
      resolved
    })
    expect(style.backgroundImage).toContain('local-file://')
    expect(style.backgroundSize).toBeDefined()

    const coverOnly = imageBackgroundStyle({
      objectFit: 'cover',
      focalPoint: { x: 0.2, y: 0.8 },
      resolved
    })
    expect(coverOnly.backgroundSize).toBe('cover')
    expect(coverOnly.backgroundPosition).toBe('20.00% 80.00%')

    const shapeStyle = shapeElementStyle({ shapeType: 'ellipse', boxStyle: shapeB.boxStyle })
    expect(shapeStyle.borderRadius).toBe(9999)
  })

  it('lock/hide/z-order builders update elements', () => {
    const slide = baseSlide([shapeA, shapeB, imageEl])
    let next = applyCommand(doc(slide), buildSetLockedCommand(slide, ['a'], true)!)
    expect(next.slides[0]!.elements.find((e) => e.id === 'a')!.locked).toBe(true)

    next = applyCommand(next, buildSetHiddenCommand(next.slides[0]!, ['b'], true)!)
    expect(next.slides[0]!.elements.find((e) => e.id === 'b')!.hidden).toBe(true)

    const front = buildBringToFrontCommand(next.slides[0]!, ['a'])!
    next = applyCommand(next, front)
    const zs = Object.fromEntries(next.slides[0]!.elements.map((e) => [e.id, e.zIndex]))
    expect(zs.a).toBeGreaterThan(zs.b!)
    expect(zs.a).toBeGreaterThan(zs.img!)

    const back = buildSendToBackCommand(next.slides[0]!, ['a'])!
    next = applyCommand(next, back)
    const zs2 = Object.fromEntries(next.slides[0]!.elements.map((e) => [e.id, e.zIndex]))
    expect(zs2.a).toBeLessThanOrEqual(Math.min(zs2.b!, zs2.img!))
  })

  it('group then transform then ungroup preserves visual bounds within 0.01', () => {
    const slide = baseSlide([shapeA, shapeB])
    const grouped = buildGroupElementsCommand(slide, ['a', 'b'], { seed: 'g1' })
    expect(grouped.ok).toBe(true)
    if (!grouped.ok) return

    let next = applyCommand(doc(slide), grouped.command)
    const groupId = grouped.groupId
    expect(next.slides[0]!.elements.every((e) => e.groupId === groupId)).toBe(true)

    // Simulate group transform: move both children by +5,+3
    next = {
      ...next,
      slides: [
        {
          ...next.slides[0]!,
          elements: next.slides[0]!.elements.map((el) => ({
            ...el,
            transform: { ...el.transform, x: el.transform.x + 5, y: el.transform.y + 3 }
          }))
        }
      ]
    }

    const beforeUngroup = new Map(
      next.slides[0]!.elements.map((el) => [el.id, { ...el.transform }] as const)
    )
    const ungroup = buildUngroupElementsCommand(next.slides[0]!, ['a', 'b'])
    expect(ungroup.ok).toBe(true)
    if (!ungroup.ok) return
    next = applyCommand(next, ungroup.command)

    for (const el of next.slides[0]!.elements) {
      expect(el.groupId).toBeUndefined()
      const before = beforeUngroup.get(el.id)!
      expect(maxVisualBoundsDelta(before, el.transform)).toBeLessThanOrEqual(0.01)
    }
  })

  it('rejects grouping legacy markers and depth beyond MAX_GROUP_DEPTH', () => {
    const legacy: NativeElement = {
      ...shapeA,
      id: 'legacy',
      groupId: LEGACY_FLAT_GROUP
    }
    const slide = baseSlide([legacy, shapeB])
    expect(buildGroupElementsCommand(slide, ['legacy', 'b']).ok).toBe(false)

    // Build nested groups up to MAX_GROUP_DEPTH then reject
    let current = baseSlide(
      Array.from({ length: 2 }, (_, i) => ({
        ...shapeA,
        id: `e${i}`,
        transform: { x: i * 10, y: 0, w: 10, h: 10 },
        zIndex: i
      }))
    )
    let parent: string | undefined
    for (let depth = 1; depth <= MAX_GROUP_DEPTH; depth += 1) {
      // Ensure at least two members each time by duplicating ids conceptually via fresh elements
      const ids = current.elements.map((e) => e.id)
      if (ids.length < 2) {
        current = {
          ...current,
          elements: [
            ...current.elements,
            {
              ...shapeB,
              id: `extra-${depth}`,
              zIndex: current.elements.length
            }
          ]
        }
      }
      const result = buildGroupElementsCommand(
        current,
        current.elements.slice(0, 2).map((e) => e.id),
        { seed: `d${depth}`, parentGroupId: parent }
      )
      expect(result.ok).toBe(true)
      if (!result.ok) return
      current = applyCommand(doc(current), result.command).slides[0]!
      parent = result.groupId
    }
    const overflow = buildGroupElementsCommand(
      current,
      current.elements.slice(0, 2).map((e) => e.id),
      { seed: 'overflow', parentGroupId: parent }
    )
    expect(overflow.ok).toBe(false)
    if (!overflow.ok) expect(overflow.reason).toBe('depth_exceeded')
  })

  it('buildGroupTransformCommand moves unlocked members by shared delta', () => {
    const slide = baseSlide(
      [
        { ...shapeA, groupId: 'g1' },
        { ...shapeB, groupId: 'g1' },
        {
          ...shapeA,
          id: 'locked',
          groupId: 'g1',
          locked: true,
          transform: { x: 70, y: 70, w: 10, h: 10 },
          zIndex: 5
        }
      ],
      [{ id: 'g1' }]
    )
    const command = buildGroupTransformCommand(slide, 'g1', (transform) => ({
      ...transform,
      x: transform.x + 4,
      y: transform.y + 2
    }))
    expect(command).not.toBeNull()
    const next = applyCommand(doc(slide), command!)
    const byId = Object.fromEntries(next.slides[0]!.elements.map((el) => [el.id, el]))
    expect(byId.a!.transform.x).toBe(shapeA.transform.x + 4)
    expect(byId.b!.transform.y).toBe(shapeB.transform.y + 2)
    expect(byId.locked!.transform.x).toBe(70)
  })

  it('re-group prunes unused prior group registry entries', () => {
    const slide = baseSlide(
      [
        { ...shapeA, groupId: 'old-g' },
        { ...shapeB, groupId: 'old-g' }
      ],
      [{ id: 'old-g' }]
    )
    const grouped = buildGroupElementsCommand(slide, ['a', 'b'], { seed: 'new' })
    expect(grouped.ok).toBe(true)
    if (!grouped.ok) return
    const next = applyCommand(doc(slide), grouped.command).slides[0]!
    expect(next.groups?.some((group) => group.id === 'old-g')).toBe(false)
    expect(next.groups?.some((group) => group.id === grouped.groupId)).toBe(true)
  })

  it('migrate preserves shape/video and image crop/focalPoint for project round-trip', () => {
    const legacy: ProjectSlide[] = [
      {
        id: 's1',
        text: '',
        elements: [
          {
            type: 'shape',
            x: 10,
            y: 12,
            w: 20,
            h: 18,
            shapeType: 'ellipse',
            boxStyle: { backgroundColor: '#123456' }
          },
          {
            type: 'video',
            x: 5,
            y: 5,
            w: 40,
            h: 30,
            videoPath: '/clip.mp4',
            muted: true,
            loop: true,
            posterPath: '/poster.jpg'
          },
          {
            type: 'image',
            x: 1,
            y: 2,
            w: 3,
            h: 4,
            imagePath: '/img.png',
            objectFit: 'cover',
            crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.6 },
            focalPoint: { x: 0.3, y: 0.7 }
          }
        ]
      }
    ]
    const migrated = migrateNativeDeckDocument(legacy)
    const projected = projectNativeDeckForPresentation(migrated)
    const elements = projected[0]!.elements ?? []
    expect(elements.map((el) => el.type)).toEqual(
      expect.arrayContaining(['shape', 'video', 'image'])
    )
    const shape = elements.find((el) => el.type === 'shape')
    expect(shape?.shapeType).toBe('ellipse')
    const video = elements.find((el) => el.type === 'video')
    expect(video?.videoPath).toBe('/clip.mp4')
    expect(video?.muted).toBe(true)
    expect(video?.posterPath).toBe('/poster.jpg')
    const image = elements.find((el) => el.type === 'image')
    expect(image?.objectFit).toBe('cover')
    expect(image?.crop).toEqual({ x: 0.1, y: 0.2, w: 0.5, h: 0.6 })
    expect(image?.focalPoint).toEqual({ x: 0.3, y: 0.7 })
  })

  it('remove unlocked elements only; locked-only selection still consumes Delete key', () => {
    const slide = baseSlide([shapeA, { ...shapeB, locked: true }])
    expect(buildRemoveUnlockedElementsCommand(slide, ['b'])).toBeNull()
    expect(shouldConsumeElementDeleteKey(['b'])).toBe(true)
    expect(shouldConsumeElementDeleteKey([])).toBe(false)

    const command = buildRemoveUnlockedElementsCommand(slide, ['a', 'b'])
    expect(command).not.toBeNull()
    const next = applyCommand(doc(slide), command!)
    expect(next.slides[0]!.elements.map((el) => el.id)).toEqual(['b'])
  })

  it('duplicate clones leave the source group and offset transforms', () => {
    const grouped = { ...shapeA, groupId: 'g1' }
    const [clone] = cloneElementsForDuplicate([grouped])
    expect(clone!.groupId).toBeUndefined()
    expect(clone!.transform.x).toBe(shapeA.transform.x + 2)
    expect(clone!.transform.y).toBe(shapeA.transform.y + 2)

    const command = createPasteCommand(
      { version: DECK_CLIPBOARD_VERSION, kind: 'elements', elements: [clone!] },
      'slide-1',
      { seed: 'dup-test' }
    )
    const next = applyCommand(
      doc(baseSlide([{ ...shapeA, groupId: 'g1' }], [{ id: 'g1' }])),
      command
    )
    const pasted = next.slides[0]!.elements.find((el) => el.id !== 'a')
    expect(pasted?.groupId).toBeUndefined()
  })
})
