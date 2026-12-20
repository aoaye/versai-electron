import { createHash, randomUUID } from 'node:crypto'
import { lstat, open, rename, rm, type FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type { ProjectData } from '../../shared/types'
import { fromLocalFileUrl } from '../../shared/utils'
import {
  portableAssetSchema,
  packageLimits,
  type PortableCue,
  type PortableAsset,
  type ServiceManifest,
  type ExportReview
} from '../../shared/servicePackage'
import { isValidProjectData } from '../planValidation'
import { inspectServicePackage, packagePrefix } from './container'

type Progress = (completed: number, total: number) => void
type Source = { file: string; asset: PortableAsset }
export interface ExportPlan {
  review: ExportReview
  prefix: Buffer
  sources: Source[]
  protectedPaths: Set<string>
}

function identity(kind: string, value: string): string {
  if (z.string().uuid().safeParse(value).success) return value
  const hash = createHash('sha256')
    .update(JSON.stringify([kind, value]))
    .digest('hex')
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    '8' + hash.slice(13, 16),
    'a' + hash.slice(17, 20),
    hash.slice(20, 32)
  ].join('-')
}

async function writeAll(output: FileHandle, chunk: Buffer): Promise<void> {
  let offset = 0
  while (offset < chunk.length) {
    const { bytesWritten } = await output.write(chunk, offset, chunk.length - offset)
    if (!bytesWritten) throw new Error('Unable to write the service package.')
    offset += bytesWritten
  }
}

async function transfer(
  file: string,
  signal: AbortSignal,
  output?: FileHandle,
  onChunk?: (n: number) => void
): Promise<{ bytes: number; sha256: string }> {
  const entry = await lstat(file)
  if (!entry.isFile() || entry.size > packageLimits.asset || !entry.size)
    throw new Error('Unsupported or empty media file.')
  const input = await open(file, 'r')
  try {
    const before = await input.stat()
    if (before.dev !== entry.dev || before.ino !== entry.ino || before.size !== entry.size)
      throw new Error('Media changed.')
    const hash = createHash('sha256')
    const buffer = Buffer.alloc(Math.min(entry.size, 512 * 1024))
    let bytes = 0
    while (bytes < entry.size) {
      signal.throwIfAborted()
      const { bytesRead } = await input.read(
        buffer,
        0,
        Math.min(buffer.length, entry.size - bytes),
        bytes
      )
      if (!bytesRead) throw new Error('Media changed.')
      const chunk = buffer.subarray(0, bytesRead)
      hash.update(chunk)
      if (output) await writeAll(output, chunk)
      bytes += bytesRead
      onChunk?.(bytesRead)
    }
    const after = await lstat(file)
    if (
      after.ino !== entry.ino ||
      after.dev !== entry.dev ||
      after.mtimeMs !== entry.mtimeMs ||
      after.size !== entry.size
    )
      throw new Error('Media changed.')
    return { bytes, sha256: hash.digest('hex') }
  } finally {
    await input.close()
  }
}

export async function collectService(
  plan: ProjectData,
  signal: AbortSignal,
  progress: Progress
): Promise<ExportPlan> {
  if (!isValidProjectData(plan) || !plan.slidesData || plan.items.length > packageLimits.entries)
    throw new Error('Invalid or oversized service plan.')
  const planId = identity('plan', plan.metadata.id)
  const sources = new Map<string, Source>()
  const paths = new Map<string, string>()
  const protectedPaths = new Set([plan.metadata.path])
  const cues: PortableCue[] = []
  const included = new Map<string, Set<string>>()
  let size = 0
  for (const item of plan.items) {
    signal.throwIfAborted()
    const pages = plan.slidesData[item.id] ?? []
    const scripture =
      item.type === 'scripture' ||
      item.scriptureSelection ||
      pages.some((s) => s.scripture || s.contentKind === 'scripture')
    const cue: PortableCue = {
      id: identity(planId, item.id),
      title: item.title.trim() || 'Untitled',
      type: item.type,
      rights: 'permitted',
      slides: [],
      dependencies: []
    }
    cues.push(cue)
    const files = new Set<string>()
    included.set(cue.id, files)
    progress(cues.length, plan.items.length)
    if (scripture) {
      cue.title = 'Scripture'
      cue.type = 'scripture'
      cue.rights = 'reference-only'
      for (const translation of [
        item.scriptureSelection?.translationId ?? 'Local translation',
        item.scriptureSelection?.secondaryTranslationId
      ]) {
        if (translation)
          cue.dependencies.push({ kind: 'translation', label: translation, reason: 'restricted' })
      }
      continue
    }
    const source = item.librarySongId ?? item.librarySlideId ?? item.libraryMediaId
    if (source) cue.sourceId = identity(item.type, source)
    if (item.songVersionId && source) cue.sourceRevisionId = identity(source, item.songVersionId)
    cue.mediaType = item.mediaType
    cue.loop = item.loop
    function issue(
      kind: PortableCue['dependencies'][number]['kind'],
      label: string,
      reason: PortableCue['dependencies'][number]['reason']
    ): void {
      if (
        !cue.dependencies.some((d) => d.kind === kind && d.label === label && d.reason === reason)
      )
        cue.dependencies.push({ kind, label, reason })
    }
    async function media(raw?: string): Promise<string | undefined> {
      if (!raw) return
      const file = fromLocalFileUrl(raw)
      const label = path.basename(file) || 'Media'
      protectedPaths.add(file)
      const known = paths.get(file)
      if (known) {
        files.add(label)
        return known
      }
      const extension = portableAssetSchema.shape.extension.safeParse(
        path.extname(file).slice(1).toLowerCase()
      )
      if (!extension.success || !path.isAbsolute(file) || /^[\\/]{2}/.test(file)) {
        issue('media', label, 'unsupported')
        return
      }
      let info
      try {
        info = await transfer(file, signal)
      } catch (error) {
        signal.throwIfAborted()
        issue(
          'media',
          label,
          (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unverified'
        )
        return
      }
      if (!sources.has(info.sha256)) {
        size += info.bytes
        if (size > packageLimits.total || sources.size >= packageLimits.entries)
          throw new Error('Too much media for a single package.')
        sources.set(info.sha256, {
          file,
          asset: { ...info, extension: extension.data, rights: 'permitted' }
        })
      }
      files.add(label)
      const ref = 'asset:' + info.sha256
      paths.set(file, ref)
      return ref
    }
    cue.filePath = await media(item.filePath)
    for (const page of pages) {
      signal.throwIfAborted()
      const {
        text,
        textColor,
        textAlign,
        layout,
        backgroundType,
        backgroundColor,
        duration,
        transition,
        transitionDuration
      } = page
      const slide: PortableCue['slides'][number] = {
        id: identity(cue.id, JSON.stringify([page.id, cue.slides.length])),
        text,
        alternateLyrics: page.alternateLyrics,
        textColor,
        textAlign,
        layout,
        backgroundType,
        backgroundColor,
        duration,
        transition,
        transitionDuration,
        imagePath: await media(page.imagePath),
        backgroundImage: await media(page.backgroundImage)
      }
      if (page.richText || page.textStyle || page.boxStyle || page.roleContent)
        issue('template', 'Custom formatting', 'unsupported')
      for (const el of page.elements ?? []) {
        const {
          type,
          x,
          y,
          w,
          h,
          rotation,
          text,
          color,
          fontFamily,
          fontSize,
          align,
          shapeType,
          objectFit,
          muted,
          loop
        } = el
        if (fontFamily) issue('font', fontFamily, 'unverified')
        if (el.richText || el.boxStyle || el.textStyle || el.crop || el.focalPoint)
          issue('deck', 'Custom layout', 'unsupported')
        slide.elements ??= []
        slide.elements.push({
          type,
          x,
          y,
          w,
          h,
          rotation,
          text,
          color,
          fontFamily,
          fontSize,
          align,
          shapeType,
          objectFit,
          muted,
          loop,
          imagePath: await media(el.imagePath),
          videoPath: await media(el.videoPath),
          posterPath: await media(el.posterPath)
        })
      }
      cue.slides.push(slide)
    }
    if (!cue.slides.length && !cue.filePath) {
      cue.rights = 'reference-only'
      if (!cue.dependencies.length)
        issue(item.type === 'song' ? 'song' : 'deck', 'Prepared content', 'missing')
    }
  }
  const assets = [...sources.values()].map((s) => s.asset)
  const title = plan.metadata.name
  const serviceDate = plan.metadata.serviceDate
  const revisionId = identity(planId, JSON.stringify({ title, serviceDate, cues, assets }))
  const manifest: ServiceManifest = {
    format: 'versai-service',
    major: 1,
    minor: 0,
    required: assets.length ? ['prepared-slides', 'local-media'] : ['prepared-slides'],
    planId,
    revisionId,
    title,
    serviceDate,
    cues,
    assets
  }
  const prefix = packagePrefix(manifest)
  return {
    prefix,
    protectedPaths,
    sources: [...sources.values()],
    review: {
      assets: assets.length,
      bytes: size + prefix.length,
      cues: cues.map(({ id, title, rights, dependencies }) => ({
        title,
        rights,
        dependencies,
        files: [...(included.get(id) ?? [])]
      }))
    }
  }
}

export async function publishService(
  plan: ExportPlan,
  destination: string,
  signal: AbortSignal,
  progress: Progress
): Promise<void> {
  if (!destination.toLowerCase().endsWith('.versai') || plan.protectedPaths.has(destination))
    throw new Error('Choose a separate .versai file.')
  const staging = path.join(path.dirname(destination), '.versai-' + randomUUID() + '.tmp')
  signal.throwIfAborted()
  const output = await open(staging, 'wx', 0o600)
  try {
    try {
      await writeAll(output, plan.prefix)
      let written = plan.prefix.length
      for (const { file, asset } of plan.sources) {
        const info = await transfer(file, signal, output, (n) => {
          written += n
          progress(written, plan.review.bytes)
        })
        if (info.sha256 !== asset.sha256)
          throw new Error('Media changed after review. Review again.')
      }
      await output.sync()
    } finally {
      await output.close()
    }
    await inspectServicePackage(staging, signal)
    signal.throwIfAborted()
    await rename(staging, destination)
  } finally {
    await rm(staging, { force: true }).catch(() => undefined)
  }
}
