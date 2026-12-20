import { mkdtemp, readFile, rm, writeFile, mkdir, stat, open } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import type { AutosaveSnapshot, ProjectData } from '../../../src/shared/types'
import { saveRevision, previewRevision } from '../../../src/main/planCheckpoints'
import { collectService, publishService } from '../../../src/main/servicePackage/export'
import { inspectServicePackage } from '../../../src/main/servicePackage/container'
import { cacheService } from '../../../src/main/servicePackage/import'
import { checkFiles } from '../../../src/main/servicePackage/checkFiles'
import { probeAutosaveRecovery, writeAutosaveSnapshot } from '../../../src/main/autosaveService'
import { inspectDependencies, replaceInDraft } from '../../../src/renderer/src/agenda/dependencies'

let mockProfile: string
jest.mock('electron', () => ({ app: { getPath: () => mockProfile } }))
const noop = (): void => {}
const inventory = { templates: new Set<string>(), assignments: { defaults: {} }, font: () => true }

it('hands a pinned repeated song across profiles, repairs one asset and recovers after a torn autosave', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'versai-handoff-'))
  const sender = path.join(root, 'sender')
  const host = path.join(root, 'host')
  const packagePath = path.join(root, 'service.versai')
  const source = path.join(sender, 'photo.png')
  const signal = new AbortController().signal
  try {
    await mkdir(sender)
    mockProfile = sender
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64'
    )
    await writeFile(source, png)
    const draft: ProjectData = {
      metadata: {
        id: 'local',
        name: 'Rehearsal',
        path: path.join(sender, 'service.json'),
        lastModified: 1
      },
      items: ['first', 'last'].map((id) => ({
        id,
        title: 'Welcome',
        type: 'song',
        librarySongId: 'shared',
        songVersionId: 'pinned'
      })),
      slidesData: {
        first: [{ id: 'one', text: 'Good morning', backgroundImage: source }],
        last: [{ id: 'two', text: 'Good morning', backgroundImage: source }]
      }
    }
    draft.items[1].serviceLyrics = 'Until next time'
    draft.slidesData.last[0].text = 'Until next time'
    const checkpoint = await saveRevision(draft, 'Prepared')
    const frozen = await previewRevision(draft.metadata, checkpoint.id)
    expect(frozen.slidesData).toEqual(draft.slidesData)
    const prepared = await collectService(
      { ...draft, items: frozen.items, slidesData: frozen.slidesData },
      signal,
      noop
    )
    expect(prepared.review.assets).toBe(1)
    await publishService(prepared, packagePath, signal, noop)
    await rm(sender, { recursive: true })
    mockProfile = host
    const { manifest } = await inspectServicePackage(packagePath)
    expect(manifest.cues[0].sourceRevisionId).toBeTruthy()
    expect(manifest.cues[0].sourceRevisionId).toBe(manifest.cues[1].sourceRevisionId)
    expect(manifest.cues[0].id).not.toBe(manifest.cues[1].id)
    const commit = jest.fn()
    const local = await cacheService(packagePath, host, manifest, signal, commit)
    await rm(packagePath)
    const [first, last] = local.items.map((i) => i.id)
    expect(local.items.map((i) => i.serviceLyrics)).toEqual(['Good morning', 'Until next time'])
    expect(local.items.map((i) => i.id)).toEqual(manifest.cues.map((c) => c.id))
    const cached = local.slidesData[first][0].backgroundImage!
    expect(await readFile(cached)).toEqual(png)
    const live = local.slidesData[first]
    const before = { items: local.items, slidesByItemId: local.slidesData, activeId: last }
    const refs = inspectDependencies(before, inventory)
    await writeFile(cached, 'damaged')
    expect((await checkFiles([cached]))[0].status).toBe('changed')
    await writeFile(cached, png)
    const replacement = path.join(host, 'new.png')
    await writeFile(replacement, png)
    const repaired = replaceInDraft(
      before,
      refs.find((r) => r.itemId === last)!,
      replacement,
      false
    )
    expect(repaired.slidesByItemId[first]).toBe(live)
    expect(repaired.slidesByItemId[last][0].backgroundImage).toBe(replacement)
    const snapshot: AutosaveSnapshot = {
      version: 1,
      savedAt: 10,
      project: local.metadata,
      items: repaired.items,
      slidesByItemId: repaired.slidesByItemId,
      session: {
        activeId: last,
        liveId: first,
        activeSlideId: repaired.slidesByItemId[last][0].id,
        liveSlideId: live[0].id
      }
    }
    await writeAutosaveSnapshot(snapshot)
    const write = await writeAutosaveSnapshot({ ...snapshot, savedAt: 11 })
    await writeFile(write.currentPath, '{"version":')
    const recovered = await probeAutosaveRecovery()
    expect(recovered.needsRecovery).toBe(true)
    expect(recovered.snapshot).toEqual(snapshot)
    expect(recovered.snapshot?.project?.portableOrigin?.revisionId).toBe(manifest.revisionId)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('streams a repeated large local asset once and reports resource use', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'versai-transfer-'))
  try {
    const mib = Number(process.env.VERSAI_HANDOFF_MIB ?? 16)
    if (!Number.isInteger(mib) || mib < 1 || mib > 512) throw new Error('Choose 1 to 512 MiB.')
    const file = path.join(root, 'synthetic.mp4')
    const pkg = path.join(root, 'clip.versai')
    const chunk = Buffer.alloc(1024 * 1024, 23)
    const output = await open(file, 'wx')
    try {
      for (let i = 0; i < mib; i++) await output.writeFile(chunk)
    } finally {
      await output.close()
    }
    const draft: ProjectData = {
      metadata: {
        id: 'local',
        name: 'Size test',
        path: path.join(root, 'draft.json'),
        lastModified: 1
      },
      items: ['intro', 'outro'].map((id) => ({ id, title: id, type: 'media', filePath: file })),
      slidesData: {}
    }
    const signal = new AbortController().signal
    const start = performance.now()
    const rss = process.memoryUsage().rss
    const prepared = await collectService(draft, signal, noop)
    expect(prepared.review.assets).toBe(1)
    await publishService(prepared, pkg, signal, noop)
    const { manifest } = await inspectServicePackage(pkg)
    const plan = await cacheService(pkg, path.join(root, 'receiver'), manifest, signal, noop)
    expect(plan.items[0].filePath).toBe(plan.items[1].filePath)
    expect((await stat(plan.items[0].filePath!)).size).toBe(mib * 1024 * 1024)
    const disk = (
      await Promise.all(
        [file, pkg, plan.items[0].filePath!, plan.metadata.path].map((file) => stat(file))
      )
    ).reduce((sum, s) => sum + s.size, 0)
    console.info(
      'Service transfer',
      JSON.stringify({
        mib,
        elapsedMs: Math.round(performance.now() - start),
        startRss: rss,
        processPeakKiB: process.resourceUsage().maxRSS,
        logicalBytes: disk
      })
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}, 90000)
