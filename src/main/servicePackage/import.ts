import { randomUUID, createHash } from 'node:crypto'
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { ProjectData } from '../../shared/types'
import type { ServiceManifest } from '../../shared/servicePackage'
import { inspectServicePackage } from './container'

export function selectedSongs(
  manifest: ServiceManifest,
  ids: string[]
): { title: string; lyrics: string }[] {
  const selected = new Set(ids)
  const songs = manifest.cues
    .filter((c) => selected.has(c.id) && c.type === 'song' && c.rights === 'permitted')
    .map((c) => ({ title: c.title, lyrics: c.slides.map((s) => s.text).join('\n\n') }))
  if (songs.length !== ids.length || songs.some((s) => !s.lyrics.trim()))
    throw new Error('Review selected songs again.')
  return songs
}

export async function cacheService(
  file: string,
  root: string,
  review: ServiceManifest,
  signal: AbortSignal,
  commit: () => void
): Promise<ProjectData> {
  const { manifest, payloadOffset } = await inspectServicePackage(file, signal)
  if (JSON.stringify(manifest) !== JSON.stringify(review))
    throw new Error('Package changed after review.')
  const id = randomUUID()
  const dest = path.join(root, id)
  const staging = dest + '.tmp'
  await mkdir(root, { recursive: true })
  await mkdir(staging, { mode: 0o700 })
  let published = false
  try {
    const paths = new Map<string, string>()
    const input = await open(file, 'r')
    try {
      let offset = payloadOffset
      for (const asset of manifest.assets) {
        signal.throwIfAborted()
        const name = asset.sha256 + '.' + asset.extension
        const stream = input.createReadStream({
          start: offset,
          end: offset + asset.bytes - 1,
          autoClose: false,
          signal
        })
        const hash = createHash('sha256')
        const output = await open(path.join(staging, name), 'wx', 0o600)
        try {
          for await (const chunk of stream) {
            signal.throwIfAborted()
            hash.update(chunk)
            await output.writeFile(chunk)
          }
          await output.sync()
        } finally {
          await output.close()
        }
        if (hash.digest('hex') !== asset.sha256) throw new Error('Asset changed during transfer.')
        paths.set('asset:' + asset.sha256, path.join(dest, name))
        offset += asset.bytes
      }
    } finally {
      await input.close()
    }
    const local = (ref?: string): string | undefined => (ref ? paths.get(ref) : undefined)
    const plan: ProjectData = {
      metadata: {
        id,
        name: manifest.title,
        path: path.join(dest, 'service.json'),
        lastModified: Date.now(),
        serviceDate: manifest.serviceDate,
        portableOrigin: { planId: manifest.planId, revisionId: manifest.revisionId }
      },
      items: [],
      slidesData: {}
    }
    for (const cue of manifest.cues) {
      const issues = cue.dependencies.map((d) => d.label + ' (' + d.reason + ')').join(', ')
      plan.items.push({
        id: cue.id,
        type: cue.rights === 'reference-only' ? 'other' : cue.type,
        title: (cue.rights === 'reference-only' ? 'Unavailable · ' : '') + cue.title,
        mediaType: cue.mediaType,
        filePath: local(cue.filePath),
        loop: cue.loop,
        portableSource: { sourceId: cue.sourceId, revisionId: cue.sourceRevisionId, issues },
        serviceLyrics:
          cue.type === 'song' && cue.slides.length
            ? cue.slides.map((s) => s.text).join('\n\n')
            : undefined
      })
      plan.slidesData[cue.id] = cue.slides.map((s) => ({
        ...s,
        imagePath: local(s.imagePath),
        backgroundImage: local(s.backgroundImage),
        elements: s.elements?.map((e) => ({
          ...e,
          imagePath: local(e.imagePath),
          videoPath: local(e.videoPath),
          posterPath: local(e.posterPath)
        }))
      }))
    }
    await writeFile(path.join(staging, 'service.json'), JSON.stringify(plan), {
      flag: 'wx',
      flush: true
    })
    signal.throwIfAborted()
    await rename(staging, dest)
    published = true
    signal.throwIfAborted()
    commit()
    return plan
  } catch (error) {
    await rm(published ? dest : staging, { recursive: true, force: true })
    throw error
  }
}
