import type { TextMark } from '../types'

export function markKey(mark: TextMark): string {
  switch (mark.type) {
    case 'bold':
    case 'italic':
    case 'underline':
    case 'strikethrough':
    case 'superscript':
    case 'subscript':
      return mark.type
    case 'color':
    case 'highlight':
    case 'fontFamily':
      return `${mark.type}:${mark.value}`
    case 'fontSize':
    case 'letterSpacing':
      return `${mark.type}:${mark.value}`
    case 'outline':
      return `outline:${mark.color}:${mark.width}`
    case 'shadow':
      return `shadow:${mark.color}:${mark.blur}:${mark.offsetX}:${mark.offsetY}`
  }
}

export function markTypeKey(mark: TextMark): string {
  return mark.type
}

export function marksEqual(a: TextMark[] | undefined, b: TextMark[] | undefined): boolean {
  const left = a ?? []
  const right = b ?? []
  if (left.length !== right.length) return false
  const keys = new Set(left.map(markKey))
  return right.every((mark) => keys.has(markKey(mark)))
}

export function hasMarkType(marks: TextMark[] | undefined, type: TextMark['type']): boolean {
  return (marks ?? []).some((mark) => mark.type === type)
}

export function getMarkOfType(
  marks: TextMark[] | undefined,
  type: TextMark['type']
): TextMark | undefined {
  return (marks ?? []).find((mark) => mark.type === type)
}

/** Replace any mark of the same type, or append. */
export function upsertMark(marks: TextMark[] | undefined, mark: TextMark): TextMark[] {
  const next = (marks ?? []).filter((candidate) => candidate.type !== mark.type)
  next.push(mark)
  return next
}

export function removeMarkType(marks: TextMark[] | undefined, type: TextMark['type']): TextMark[] {
  return (marks ?? []).filter((mark) => mark.type !== type)
}

export function toggleBooleanMark(
  marks: TextMark[] | undefined,
  type: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'superscript' | 'subscript'
): TextMark[] {
  if (hasMarkType(marks, type)) return removeMarkType(marks, type)
  return upsertMark(marks, { type })
}

export function sortMarks(marks: TextMark[]): TextMark[] {
  return [...marks].sort((a, b) => markKey(a).localeCompare(markKey(b)))
}
