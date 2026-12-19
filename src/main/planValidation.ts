import { z } from 'zod'
import type { AutosaveSnapshot } from '../shared/types'

// Validate the common persistence envelope only. Keep the original payload so
// schema checks never strip rich text, song links or optional recovery fields.
const metadata = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  path: z.string().optional()
})
const items = z
  .array(
    z.object({
      id: z.string().min(1),
      title: z.string(),
      serviceLyrics: z.string().optional(),
      type: z.enum(['song', 'scripture', 'presentation', 'media', 'other'])
    })
  )
  .refine((entries) => {
    const ids = new Set<string>()
    for (const { id } of entries) {
      if (ids.has(id) || Object.hasOwn(Object.prototype, id)) return false
      ids.add(id)
    }
    return true
  })
const slides = z.record(z.string(), z.array(z.object({ id: z.string().min(1), text: z.string() })))

// Legacy plans may omit slides. Autosaves must be able to restore their slide map.
const plan = z.object({ metadata, items, slidesData: slides.optional() })
const recovery = z.object({
  version: z.literal(1),
  savedAt: z.number().finite(),
  project: metadata.nullish(),
  items,
  slidesByItemId: slides,
  session: z.object({
    activeId: z.string(),
    liveId: z.string(),
    activeSlideId: z.string(),
    liveSlideId: z.string()
  })
})

export function isValidProjectData(data: unknown): boolean {
  return plan.safeParse(data).success
}

export function isValidSnapshot(data: unknown): data is AutosaveSnapshot {
  return recovery.safeParse(data).success
}
