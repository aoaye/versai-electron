import { z } from 'zod'

export const packageLimits = {
  manifest: 8 * 1024 ** 2,
  asset: 8 * 1024 ** 3,
  total: 32 * 1024 ** 3,
  entries: 4096
} as const

const digest = z.string().regex(/^[0-9a-f]{64}$/)
const id = z.string().uuid()
const label = z.string().trim().min(1).max(512)
const color = z.string().regex(/^#[0-9a-f]{3,8}$/i)
const align = z.enum(['left', 'center', 'right', 'justify'])
const time = z.number().finite().min(0).max(86400000)
const position = z.number().finite().min(-10000).max(10000)
const mediaRef = z.string().regex(/^asset:[0-9a-f]{64}$/)
const element = z.strictObject({
  type: z.enum(['text', 'image', 'video', 'shape']),
  x: position,
  y: position,
  w: position,
  h: position,
  rotation: position.optional(),
  text: z.string().optional(),
  color: color.optional(),
  fontFamily: label.optional(),
  fontSize: position.optional(),
  align: align.optional(),
  imagePath: mediaRef.optional(),
  videoPath: mediaRef.optional(),
  posterPath: mediaRef.optional(),
  shapeType: z.enum(['rect', 'ellipse', 'line']).optional(),
  objectFit: z.enum(['contain', 'cover', 'fill']).optional(),
  muted: z.boolean().optional(),
  loop: z.boolean().optional()
})

const slide = z.strictObject({
  id,
  text: z.string(),
  alternateLyrics: z
    .strictObject({
      translation: z.string().optional(),
      transliteration: z.string().optional(),
      color: color.optional(),
      scale: z.number().min(0.5).max(1.5).optional()
    })
    .optional(),
  textColor: color.optional(),
  textAlign: align.optional(),
  layout: z
    .enum(['text-only', 'image-only', 'split-horizontal', 'split-vertical', 'lower-third'])
    .optional(),
  backgroundType: z.enum(['color', 'image', 'video', 'none']).optional(),
  backgroundColor: color.optional(),
  imagePath: mediaRef.optional(),
  backgroundImage: mediaRef.optional(),
  elements: z.array(element).max(2048).optional(),
  duration: time.optional(),
  transitionDuration: time.optional(),
  transition: z.enum(['cut', 'fade']).optional()
})
export const portableAssetSchema = z.strictObject({
  sha256: digest,
  bytes: z.number().int().positive().max(packageLimits.asset),
  extension: z.enum([
    'png',
    'jpg',
    'jpeg',
    'gif',
    'webp',
    'bmp',
    'mp4',
    'webm',
    'mov',
    'avi',
    'mkv',
    'ogg',
    'mp3',
    'wav',
    'm4a',
    'aac',
    'flac'
  ]),
  rights: z.literal('permitted')
})
const dependency = z.strictObject({
  kind: z.enum(['media', 'font', 'translation', 'template', 'song', 'deck']),
  label,
  reason: z.enum(['missing', 'restricted', 'unsupported', 'unverified'])
})
const cue = z.strictObject({
  id,
  title: label,
  type: z.enum(['song', 'scripture', 'presentation', 'media', 'other']),
  sourceId: id.optional(),
  sourceRevisionId: id.optional(),
  rights: z.enum(['permitted', 'reference-only']),
  slides: z.array(slide),
  filePath: mediaRef.optional(),
  mediaType: z.enum(['image', 'video', 'audio', 'background']).optional(),
  loop: z.boolean().optional(),
  dependencies: z.array(dependency)
})

export const serviceManifest = z
  .strictObject({
    format: z.literal('versai-service'),
    major: z.literal(1),
    minor: z.number().int().nonnegative(),
    required: z.array(z.enum(['prepared-slides', 'local-media'])).max(2),
    planId: id,
    revisionId: id,
    parentRevisionId: id.optional(),
    title: label,
    serviceDate: z.string().date().optional(),
    cues: z.array(cue).max(packageLimits.entries),
    assets: z.array(portableAssetSchema).max(packageLimits.entries)
  })
  .superRefine((manifest, ctx) => {
    const fail = (message: string): void => ctx.addIssue({ code: 'custom', message })
    const files = new Set(manifest.assets.map((a) => a.sha256))
    if (files.size !== manifest.assets.length) fail('Duplicate asset')
    if (manifest.assets.reduce((n, a) => n + a.bytes, 0) > packageLimits.total)
      fail('Package exceeds size limit')
    const required = new Set(manifest.required)
    if (
      required.size !== manifest.required.length ||
      !required.has('prepared-slides') ||
      (files.size && !required.has('local-media'))
    )
      fail('Invalid required capabilities')
    const used = new Set<string>()
    const ids = new Set<string>()
    function unique(value: string): void {
      if (ids.has(value)) fail('Duplicate occurrence or slide ID')
      ids.add(value)
    }
    function ref(value?: string): void {
      if (!value) return
      const key = value.slice(6)
      if (!files.has(key)) fail('Missing asset entry')
      used.add(key)
    }
    for (const item of manifest.cues) {
      unique(item.id)
      if (
        item.rights === 'reference-only' &&
        (item.slides.length || item.filePath || !item.dependencies.length)
      )
        fail('Reference-only cue contains content or lacks a reason')
      if (item.sourceRevisionId && !item.sourceId) fail('Source revision requires a source')
      ref(item.filePath)
      for (const page of item.slides) {
        unique(page.id)
        ref(page.imagePath)
        ref(page.backgroundImage)
        for (const part of page.elements ?? []) {
          ref(part.imagePath)
          ref(part.videoPath)
          ref(part.posterPath)
        }
      }
    }
    if (used.size !== files.size) fail('Unreferenced asset')
  })
export type ServiceManifest = z.infer<typeof serviceManifest>
export type PortableCue = ServiceManifest['cues'][number]
export type PortableAsset = ServiceManifest['assets'][number]

export interface ExportReview {
  bytes: number
  assets: number
  cues: (Pick<PortableCue, 'title' | 'rights' | 'dependencies'> & { files: string[] })[]
}

export interface FileCheck {
  file: string
  status: 'missing' | 'changed' | 'unavailable' | 'verified' | 'present'
  bytes?: number
  modified?: number
}
