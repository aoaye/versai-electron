export type CompatibilityErrorCode = 'malformed' | 'unsupported_version' | 'invalid_document'

export type CompatibilityResult<T> =
  | { ok: true; value: T }
  | {
      ok: false
      code: CompatibilityErrorCode
      message: string
    }
