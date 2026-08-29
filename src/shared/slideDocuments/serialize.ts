import type { NativeDeckDocument, NativeDeckEnvelope } from './types'

export function serializeNativeDeckDocument(doc: NativeDeckDocument): string {
  return JSON.stringify(doc)
}

export function serializeNativeDeckEnvelope(doc: NativeDeckDocument, loop: boolean): string {
  const envelope: NativeDeckEnvelope = {
    type: 'native',
    loop,
    ...doc
  }
  return JSON.stringify(envelope)
}
