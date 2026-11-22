import { resolveKeyboardScope } from '../../../src/renderer/src/keyboard/scope'

describe('resolveKeyboardScope', () => {
  it('reads a registered data-kbd-scope from the target or an ancestor', () => {
    const root = document.createElement('div')
    root.setAttribute('data-kbd-scope', 'media-grid')
    const child = document.createElement('button')
    root.appendChild(child)
    document.body.appendChild(root)

    expect(resolveKeyboardScope(root)).toBe('media-grid')
    expect(resolveKeyboardScope(child)).toBe('media-grid')
    root.remove()
  })

  it('infers text-entry for text inputs, textareas, and contenteditable', () => {
    const input = document.createElement('input')
    const textarea = document.createElement('textarea')
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    document.body.append(input, textarea, editable)

    expect(resolveKeyboardScope(input)).toBe('text-entry')
    expect(resolveKeyboardScope(textarea)).toBe('text-entry')
    expect(resolveKeyboardScope(editable)).toBe('text-entry')
    input.remove()
    textarea.remove()
    editable.remove()
  })

  it('prefers text-entry when a text field is nested inside another scope', () => {
    const root = document.createElement('div')
    root.setAttribute('data-kbd-scope', 'media-grid')
    const input = document.createElement('input')
    root.appendChild(input)
    document.body.appendChild(root)

    expect(resolveKeyboardScope(input)).toBe('text-entry')
    expect(resolveKeyboardScope(root)).toBe('media-grid')
    root.remove()
  })

  it('lets deck-editor and song-editor own undo shortcuts from their text fields', () => {
    const deckRoot = document.createElement('div')
    deckRoot.setAttribute('data-kbd-scope', 'deck-editor')
    const deckTextarea = document.createElement('textarea')
    deckRoot.appendChild(deckTextarea)
    document.body.appendChild(deckRoot)

    const songRoot = document.createElement('div')
    songRoot.setAttribute('data-kbd-scope', 'song-editor')
    const songTextarea = document.createElement('textarea')
    songRoot.appendChild(songTextarea)
    document.body.appendChild(songRoot)

    expect(resolveKeyboardScope(deckTextarea)).toBe('deck-editor')
    expect(resolveKeyboardScope(songRoot)).toBe('song-editor')
    expect(resolveKeyboardScope(songTextarea)).toBe('song-editor')
    deckRoot.remove()
    songRoot.remove()
  })

  it('recognizes the result-list scope used by scripture search results', () => {
    const root = document.createElement('div')
    root.setAttribute('data-kbd-scope', 'result-list')
    document.body.appendChild(root)
    expect(resolveKeyboardScope(root)).toBe('result-list')
    root.remove()
  })

  it('ignores unknown scope attributes and non-text inputs', () => {
    const unknown = document.createElement('div')
    unknown.setAttribute('data-kbd-scope', 'not-a-scope')
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    document.body.append(unknown, checkbox)

    expect(resolveKeyboardScope(unknown)).toBeNull()
    expect(resolveKeyboardScope(checkbox)).toBeNull()
    unknown.remove()
    checkbox.remove()
  })
})
