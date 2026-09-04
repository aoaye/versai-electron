import { z } from 'zod'
import { LOCAL_CONTROL_PROTOCOL_VERSION } from './protocolVersion'

const idSchema = z.string().min(1).max(128)

/** Inbound frames — strict; reject FS/SQL/Electron leakage fields by forbidding unknown keys. */
export const localControlHelloSchema = z
  .object({
    v: z.number().int().positive(),
    type: z.literal('hello'),
    id: idSchema,
    supportedVersions: z.array(z.number().int().positive()).min(1).max(8),
    clientName: z.string().max(64).optional()
  })
  .strict()

export const localControlAuthSchema = z
  .object({
    v: z.number().int().positive(),
    type: z.literal('auth'),
    id: idSchema,
    token: z.string().max(512).optional()
  })
  .strict()

export const localControlPairSchema = z
  .object({
    v: z.number().int().positive(),
    type: z.literal('pair'),
    id: idSchema,
    code: z.string().min(4).max(32),
    clientName: z.string().max(64).optional()
  })
  .strict()

export const localControlCommandSchema = z
  .object({
    v: z.number().int().positive(),
    type: z.literal('command'),
    id: idSchema,
    commandId: z.string().min(1).max(128),
    params: z.record(z.string(), z.unknown()).optional(),
    target: z
      .object({
        kind: z.string().min(1).max(64),
        id: z.string().max(256).nullable()
      })
      .strict()
      .optional(),
    idempotencyKey: z.string().max(256).nullable().optional(),
    correlationId: z.string().max(128).optional(),
    cancelTokenId: z.string().max(128).nullable().optional()
  })
  .strict()

export const localControlQuerySchema = z
  .object({
    v: z.number().int().positive(),
    type: z.literal('query'),
    id: idSchema,
    queryId: z.string().min(1).max(128),
    params: z.record(z.string(), z.unknown()).optional()
  })
  .strict()

export const localControlSubscribeSchema = z
  .object({
    v: z.number().int().positive(),
    type: z.literal('subscribe'),
    id: idSchema,
    eventIds: z.array(z.string().min(1).max(128)).max(32),
    wantSnapshot: z.boolean().optional()
  })
  .strict()

export const localControlUnsubscribeSchema = z
  .object({
    v: z.number().int().positive(),
    type: z.literal('unsubscribe'),
    id: idSchema,
    eventIds: z.array(z.string().min(1).max(128)).max(32).optional()
  })
  .strict()

export const localControlPingSchema = z
  .object({
    v: z.number().int().positive(),
    type: z.literal('ping'),
    id: idSchema
  })
  .strict()

const inboundUnion = z.discriminatedUnion('type', [
  localControlHelloSchema,
  localControlAuthSchema,
  localControlPairSchema,
  localControlCommandSchema,
  localControlQuerySchema,
  localControlSubscribeSchema,
  localControlUnsubscribeSchema,
  localControlPingSchema
])

const FORBIDDEN_KEYS = new Set([
  'path',
  'filePath',
  'sql',
  'querySql',
  'accessToken',
  'providerToken',
  'tokenHash',
  'tokenSalt',
  'electron',
  'BrowserWindow',
  'store',
  'db',
  'churchLogoPath'
])

export function assertNoForbiddenKeys(value: unknown, path = ''): string | null {
  if (value == null || typeof value !== 'object') return null
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const err = assertNoForbiddenKeys(value[i], `${path}[${i}]`)
      if (err) return err
    }
    return null
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return `Forbidden field ${path ? `${path}.` : ''}${key}`
    }
    const err = assertNoForbiddenKeys(child, path ? `${path}.${key}` : key)
    if (err) return err
  }
  return null
}

export function parseLocalControlClientMessage(
  raw: unknown
):
  | { ok: true; message: z.infer<typeof inboundUnion> }
  | { ok: false; code: string; message: string } {
  const forbidden = assertNoForbiddenKeys(raw)
  if (forbidden) {
    return { ok: false, code: 'forbidden_field', message: forbidden }
  }
  const parsed = inboundUnion.safeParse(raw)
  if (!parsed.success) {
    return {
      ok: false,
      code: 'malformed_frame',
      message: parsed.error.issues[0]?.message ?? 'Invalid frame'
    }
  }
  if (parsed.data.v !== LOCAL_CONTROL_PROTOCOL_VERSION && parsed.data.type !== 'hello') {
    return {
      ok: false,
      code: 'protocol_version',
      message: `Expected protocol version ${LOCAL_CONTROL_PROTOCOL_VERSION}`
    }
  }
  return { ok: true, message: parsed.data }
}
