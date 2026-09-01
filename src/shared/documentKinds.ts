/**
 * Supported document kinds for the multi-document workspace (VRS-198).
 */

export const DOCUMENT_KINDS = ['song', 'slide-deck'] as const

export type DocumentKind = (typeof DOCUMENT_KINDS)[number]

export function isDocumentKind(value: unknown): value is DocumentKind {
  return typeof value === 'string' && (DOCUMENT_KINDS as readonly string[]).includes(value)
}
