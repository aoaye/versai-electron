import { z } from 'zod'

export const pathSchema = z.string().min(1, 'Path is required')
export const idSchema = z.string().min(1, 'ID is required')
export const pausedSchema = z.boolean()
