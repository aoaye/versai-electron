import type { NativeDeckDocument, NativeElement } from './slideDocuments/types'
import type { VersaiSpeakerReviewBundle } from './ipc/versaiApi'
import { validateNativeDeckDocument } from './slideDocuments/validators'

export interface StudioLine {
  id: string
  text: string
  startServiceUs?: number | null
  endServiceUs?: number | null
}
export interface StudioSession {
  version: 1
  deck: NativeDeckDocument | null
  service: null | {
    runId: string
    audio: Pick<
      VersaiSpeakerReviewBundle,
      'playbackUri' | 'recordingOriginUs' | 'recordingSampleRate' | 'clockMappingSegments' | 'turns'
    > | null
    transcript: StudioLine[]
    clips: StudioLine[]
  }
}
export type StudioSelection =
  | { kind: 'elements'; elements: NativeElement[] }
  | { kind: 'quote'; line: StudioLine }
  | { kind: 'scripture'; reference: string; translation: string; text: string }
export function serializeSession(session: StudioSession): string {
  if (
    session.version !== 1 ||
    (!session.deck && !session.service) ||
    (session.deck && !validateNativeDeckDocument(session.deck).ok)
  )
    throw Error('Invalid Studio session')
  return JSON.stringify(session)
}
export function studioClipboard(item: StudioSelection): Record<string, string> {
  const text =
    item.kind === 'scripture'
      ? item.text + '\n' + item.reference + ' (' + item.translation + ')'
      : item.kind === 'quote'
        ? item.line.text
        : item.elements
            .map((e) =>
              e.kind === 'richText'
                ? e.content.blocks.map((b) => b.spans.map((s) => s.text).join('')).join('\n')
                : e.kind
            )
            .join('\n')
  return {
    'text/plain': text,
    'web application/vnd.versai.layers+json': JSON.stringify({ version: 1, ...item })
  }
}
function paths(input: unknown): Set<string> {
  const paths = new Set<string>()
  JSON.stringify(input, (key, value) => {
    if (key === 'path' && typeof value === 'string') paths.add(value)
    return value
  })
  return paths
}
export function studioUpdate(
  before: NativeDeckDocument,
  input: unknown
): NativeDeckDocument | null {
  const result = validateNativeDeckDocument(input)
  if (!result.ok || !result.value.slides.length) return null
  const allowed = paths(before)
  return [...paths(result.value)].every((path) => allowed.has(path)) ? result.value : null
}
export interface StudioApi {
  available: () => Promise<boolean>
  open: (session: StudioSession) => Promise<void>
  onDeck: (callback: (before: NativeDeckDocument, next: NativeDeckDocument) => void) => () => void
}
