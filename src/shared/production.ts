import { z } from 'zod'
export type Destination = 'Audience' | 'Stream'
export const noticeDraftSchema = z
  .object({
    text: z.string().trim().min(1).max(120),
    seconds: z.number().int().min(1).max(300),
    position: z.enum(['top', 'bottom']),
    size: z.enum(['standard', 'large']),
    contrast: z.enum(['dark', 'light'])
  })
  .strict()
export type NoticeDraft = z.infer<typeof noticeDraftSchema>
export const publishedNoticeSchema = noticeDraftSchema
  .extend({
    expiresAt: z.number().int().positive().safe()
  })
  .strict()
export type PublishedNotice = Readonly<z.infer<typeof publishedNoticeSchema>>
export const defaultNotice: NoticeDraft = {
  text: '',
  seconds: 15,
  position: 'bottom',
  size: 'standard',
  contrast: 'dark'
}
export interface Layers {
  image?: string
  inset?: boolean
  notice?: PublishedNotice
}
