/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react'
import { useSongEditorHistory } from '../../../src/renderer/src/hooks/useSongEditorHistory'
import {
  buildPersistedStructureFromLyrics,
  emptySongEditorDocument
} from '../../../src/shared/songModel'

if (typeof globalThis.structuredClone !== 'function') {
  globalThis.structuredClone = <T>(value: T): T => JSON.parse(JSON.stringify(value))
}

describe('useSongEditorHistory (UI-21)', () => {
  it('synchronously returns command results on dispatch, tracks dirty state, and supports undo/redo/markSaved/replaceDocument', () => {
    const initial = emptySongEditorDocument({ songId: 'song-1', title: 'Initial Title' })
    const { result } = renderHook(() => useSongEditorHistory(initial))

    expect(result.current.isDirty).toBe(false)
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(false)

    let dispatchResult!: ReturnType<typeof result.current.dispatch>
    act(() => {
      dispatchResult = result.current.dispatch({ type: 'set_title', title: 'Updated Title' })
    })

    expect(dispatchResult.doc.title).toBe('Updated Title')
    expect(dispatchResult.conflicts).toEqual([])
    expect(result.current.document.title).toBe('Updated Title')
    expect(result.current.isDirty).toBe(true)
    expect(result.current.canUndo).toBe(true)

    act(() => {
      result.current.undo()
    })
    expect(result.current.document.title).toBe('Initial Title')
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(true)

    act(() => {
      result.current.redo()
    })
    expect(result.current.document.title).toBe('Updated Title')

    act(() => {
      result.current.markSaved()
    })
    expect(result.current.isDirty).toBe(false)

    const replacement = emptySongEditorDocument({ songId: 'song-2', title: 'Other Song' })
    act(() => {
      result.current.replaceDocument(replacement)
    })
    expect(result.current.document.title).toBe('Other Song')
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(false)
    expect(result.current.isDirty).toBe(false)
  })

  it('preserves state and surfaces lastConflicts when resolveConflicts is block', () => {
    const structure = buildPersistedStructureFromLyrics({
      songId: 'song-c',
      lyrics: 'Amazing grace how sweet the sound',
      verseArrangement: null
    })
    const lineId = structure.lines[0].id
    structure.chords.push({
      id: 'chord-1',
      lineId,
      anchor: { kind: 'lyric_range', startOffset: 8, endOffset: 13 },
      chord: {
        sourceToken: 'G',
        canonical: null
      }
    })

    const doc = emptySongEditorDocument({ songId: 'song-c', title: 'Grace' })
    doc.structure = structure

    const { result } = renderHook(() => useSongEditorHistory(doc))

    let blockedResult!: ReturnType<typeof result.current.dispatch>
    act(() => {
      blockedResult = result.current.dispatch({
        type: 'replace_line_text',
        lineId,
        displayText: 'Short',
        resolveConflicts: 'block'
      })
    })

    expect(blockedResult.conflicts.length).toBeGreaterThan(0)
    expect(result.current.lastConflicts.length).toBeGreaterThan(0)
    expect(result.current.document.structure.lines[0].displayText).toBe(
      'Amazing grace how sweet the sound'
    )
    expect(result.current.isDirty).toBe(false)
  })
})
