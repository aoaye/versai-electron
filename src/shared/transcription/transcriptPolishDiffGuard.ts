export interface DisplayPolishDiffResult {
  ok: boolean
  errors: string[]
}

// The recognizer can leave a partial "(blank audio)" marker. Other bracketed
// material may contain speech, so it participates in word conservation.
const BLANK_AUDIO_MARKER = /\(\s*(?:blank audio\s*\)|bla(?:n(?:k(?: audio)?)?)?\s*$)/gi

function words(text: string): string[] {
  return (
    text
      .normalize('NFC')
      .toLowerCase()
      .replace(/’/g, "'")
      .match(/[\p{L}\p{M}\p{N}]+(?:['-][\p{L}\p{M}\p{N}]+)*/gu) ?? []
  )
}

/** Quality polish may change presentation while preserving each word in order. */
export function validateDisplayPolishDiff(
  rawText: string,
  candidateText: string
): DisplayPolishDiffResult {
  const source = words(rawText.replace(BLANK_AUDIO_MARKER, ' '))
  const candidate = words(candidateText)
  if (!source.length || !candidate.length) return { ok: false, errors: ['No lexical words'] }
  if (/[()[\]]/.test(candidateText))
    return { ok: false, errors: ['Candidate contains bracketed material'] }
  if (source.length !== candidate.length || source.some((word, i) => word !== candidate[i]))
    return { ok: false, errors: ['Display polish must preserve every word in order'] }
  // Existing punctuation inside numeric values carries meaning (3:16, 3.16,
  // 3–16). Also protect signs, currency and percentages when present.
  const values = (text: string) =>
    text.match(/[+\-−\p{Sc}]?\p{N}+(?:[.,:/–−-]\p{N}+)*[%‰]?/gu) ?? []
  const before = values(rawText)
  const after = values(candidateText)
  if (before.length !== after.length || before.some((value, i) => value !== after[i]))
    return { ok: false, errors: ['Display polish changed a numeric value'] }
  return { ok: true, errors: [] }
}
