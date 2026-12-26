import { z } from 'zod'
import { personSchema } from './person'
import { participantDisplayLabelSchema } from './serviceParticipant'

export const directoryPersonSchema = personSchema
  .pick({
    id: true,
    displayName: true,
    role: true,
    updatedAt: true,
    deletionGeneration: true,
    status: true
  })
  .extend({ status: z.literal('ACTIVE') })
  .strict()
export type DirectoryPerson = z.infer<typeof directoryPersonSchema>
export const directoryChangeSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('rename'),
      source: directoryPersonSchema,
      name: z.string().trim().pipe(participantDisplayLabelSchema)
    })
    .strict(),
  z
    .object({
      kind: z.literal('merge'),
      source: directoryPersonSchema,
      keep: directoryPersonSchema,
      confirmed: z.literal(true)
    })
    .strict()
])
export type DirectoryChange = z.infer<typeof directoryChangeSchema>
