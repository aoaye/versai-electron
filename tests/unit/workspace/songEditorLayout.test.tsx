/** @jest-environment jsdom */
import { createRef } from 'react'
import { SongDocumentPanel } from '../../../src/renderer/src/components/workspace/SongDocumentPanel'
import { ToastProvider } from '../../../src/renderer/src/components/ui/Toast'
import { hydrateSongRecoveryDraft } from '../../../src/renderer/src/documents/songDocumentAdapter'
import {
  parseSongRecoveryDraft,
  serializeSongRecoveryDraft
} from '../../../src/renderer/src/documents/songRecoveryDraft'
import { buildDocumentRecoverySnapshot } from '../../../src/renderer/src/documents/documentRecoveryCapture'
import { readDraft } from '../../../src/renderer/src/documents/useRecoveryDraft'
import { getSongEditorHandle } from '../../../src/renderer/src/documents/songDocumentController'
import { useDocumentWorkspaceStore } from '../../../src/renderer/src/stores/documentWorkspaceStore'
import { useSongStore } from '../../../src/renderer/src/stores/songStore'
import { documentPanelIdForSession } from '../../../src/shared/documentSession'
import { act, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  SongEditor,
  type SongEditorRef
} from '../../../src/renderer/src/components/workspace/SongEditor'
import { SongMusicControls } from '../../../src/renderer/src/components/workspace/SongMusicControls'
import {
  applySongEditorCommand,
  buildPersistedStructureFromLyrics,
  defaultProjectionState,
  emptySongEditorDocument
} from '../../../src/shared/songModel'
import type { SongWithTags } from '../../../src/shared/types'

jest.mock('../../../src/renderer/src/keyboard/useKeyboardScope', () => ({
  useKeyboardScope: jest.fn()
}))

if (typeof globalThis.structuredClone !== 'function') {
  globalThis.structuredClone = <T,>(value: T): T => JSON.parse(JSON.stringify(value))
}

function installBaseMockApi(options?: {
  getStructure?: jest.Mock
  saveContentVersion?: jest.Mock
}): { listModels: jest.Mock } {
  const listModels = jest.fn().mockResolvedValue({
    success: true,
    data: { activeModelId: 'deterministic-parser', models: [] }
  })
  ;(window as unknown as { api: unknown }).api = {
    structuredGeneration: {
      listModels,
      onInstallProgress: jest.fn().mockReturnValue(() => {}),
      run: jest.fn()
    },
    songs: {
      getStructure:
        options?.getStructure ?? jest.fn().mockResolvedValue({ success: false, data: null }),
      saveContentVersion:
        options?.saveContentVersion ??
        jest.fn().mockResolvedValue({ success: true, data: { versionId: 'ver-1' } })
    }
  }
  return { listModels }
}

describe('SongEditor layout & collapsible Stage controls (UI-21)', () => {
  let listModels: jest.Mock

  beforeEach(() => {
    ;({ listModels } = installBaseMockApi())
  })

  it('prepares reviewed pages offline, remembers the marker and undoes the import in one step', async () => {
    localStorage.clear()
    const editor = createRef<SongEditorRef>()
    render(<SongEditor ref={editor} song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Import lyrics' }))
    fireEvent.change(screen.getByLabelText('Song name'), { target: { value: 'Rehearsal' } })
    fireEvent.click(screen.getByText('Paste lyrics'))
    fireEvent.change(screen.getByLabelText('Lyric draft'), {
      target: { value: 'A\nB\nC\nD\nxxx\nE' }
    })
    fireEvent.click(screen.getByText('Review slides'))
    fireEvent.change(screen.getByLabelText(/Split marker/), { target: { value: 'xxx' } })
    expect(screen.getByLabelText('Slide preview').children.length).toBe(3)
    fireEvent.click(screen.getByRole('button', { name: 'Apply reviewed slides' }))
    expect((screen.getByLabelText('Title *') as HTMLInputElement).value).toBe('Rehearsal')
    expect(
      (screen.getByLabelText('Bulk lyrics paste field') as HTMLTextAreaElement).value
    ).toContain('D\nE')
    act(() => {
      editor.current?.undo()
    })
    expect((screen.getByLabelText('Title *') as HTMLInputElement).value).toBe('Untitled Song')
    expect((screen.getByLabelText('Bulk lyrics paste field') as HTMLTextAreaElement).value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Import lyrics' }))
    fireEvent.click(screen.getByText('Paste lyrics'))
    fireEvent.change(screen.getByLabelText('Lyric draft'), { target: { value: 'x' } })
    fireEvent.click(screen.getByText('Review slides'))
    expect((screen.getByLabelText(/Split marker/) as HTMLInputElement).value).toBe('xxx')
    localStorage.clear()
  })

  it('pins Title and Save Song and keeps optional details in the lyrics scroll area', async () => {
    render(<SongEditor song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())

    const header = screen.getByTestId('song-editor-header')
    const body = screen.getByTestId('song-editor-body')

    expect(header.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(header.contains(screen.getByLabelText('Title *'))).toBe(true)
    expect(body.contains(screen.getByLabelText('Artist'))).toBe(true)
    expect(body.contains(screen.getByLabelText('Composer'))).toBe(true)
    expect(body.contains(screen.getByLabelText('Tags (comma-separated)'))).toBe(true)
    expect(header.contains(screen.getByRole('button', { name: /Save Song/i }))).toBe(true)
  })

  it('validates empty/whitespace Title before saving and shows error banner', async () => {
    const onSave = jest.fn()
    render(<SongEditor song={null} onSave={onSave} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())

    const titleInput = screen.getByLabelText('Title *') as HTMLInputElement
    fireEvent.change(titleInput, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: /Save Song/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Title is required')
    })
    expect(onSave).not.toHaveBeenCalled()
  })

  it('renders a single section-marker toolbar and supports mouse and Shift+Tab bulk marker insertion vs structured section creation', async () => {
    const user = userEvent.setup()
    render(<SongEditor song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())

    expect(screen.queryByText('[verse]')).toBeNull()
    expect(screen.queryByText('[chorus]')).toBeNull()
    expect(screen.getAllByRole('button', { name: '+ Verse' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: '+ Chorus' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: '+ Bridge' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: '+ Tag' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: '+ Outro' })).toHaveLength(1)

    const textarea = screen.getByLabelText('Bulk lyrics paste field') as HTMLTextAreaElement
    const chorusBtn = screen.getByRole('button', { name: '+ Chorus' })
    const outroBtn = screen.getByRole('button', { name: '+ Outro' })
    const verseBtn = screen.getByRole('button', { name: '+ Verse' })

    const flushAnimationFrame = (): Promise<void> =>
      act(async () => {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      })

    await user.click(textarea)
    const mouseDownEvent = createEvent.mouseDown(chorusBtn)
    fireEvent(chorusBtn, mouseDownEvent)
    expect(mouseDownEvent.defaultPrevented).toBe(true)
    fireEvent.click(chorusBtn)
    await flushAnimationFrame()
    expect(textarea.value).toContain('[chorus]\n')
    expect(screen.queryByLabelText('Chorus 1 section')).toBeNull()

    // Real Shift+Tab from Bulk textarea lands directly on the toolbar (+ Outro) without passing Apply lyrics
    await user.tab({ shift: true })
    expect(document.activeElement).toBe(outroBtn)
    await user.keyboard('{Enter}')
    await flushAnimationFrame()
    expect(textarea.value).toContain('[outro]\n')
    expect(screen.queryByLabelText('Outro 1 section')).toBeNull()

    // Leaving toolbar to another control switches back to structured section insertion
    await user.click(screen.getByLabelText('Title *'))
    await user.click(verseBtn)
    expect(screen.getByLabelText('Verse 1 section')).toBeTruthy()
  })

  it('opens SongEditorHelpModal with consolidated toolbar instructions when How to use is clicked', async () => {
    const user = userEvent.setup()
    render(<SongEditor song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())

    await user.click(screen.getByRole('button', { name: /How to use/i }))
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain('+ Verse')
    expect(dialog.textContent).toContain('+ Chorus')
    expect(dialog.textContent).not.toContain('palette buttons')
  })

  it('keeps Music & Chords (Stage) collapsed by default with sibling InfoTooltip, toggles all 8 controls, and reveals tooltip content', async () => {
    render(<SongEditor song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())

    const accordion = screen.getByTestId('song-music-controls')
    const toggleBtn = screen.getByRole('button', { name: /^Music & Chords \(Stage\)$/i })
    const tooltipBtn = screen.getByRole('button', { name: 'About Music & Chords (Stage)' })

    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false')
    expect(toggleBtn.contains(tooltipBtn)).toBe(false)
    expect(accordion.contains(tooltipBtn)).toBe(true)
    expect(screen.queryByLabelText('Original concert key')).toBeNull()

    fireEvent.click(tooltipBtn)
    expect(screen.getByRole('tooltip').textContent).toContain('Stage Confidence')

    fireEvent.click(toggleBtn)
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByLabelText('Original concert key')).toBeTruthy()
    expect(screen.getByLabelText('Default concert key')).toBeTruthy()
    expect(screen.getByLabelText('Display concert key')).toBeTruthy()
    expect(screen.getByLabelText('Capo frets')).toBeTruthy()
    expect(screen.getByLabelText('Tempo BPM')).toBeTruthy()
    expect(screen.getByLabelText('Time signature')).toBeTruthy()
    expect(screen.getByLabelText('Chord notation system')).toBeTruthy()
    expect(screen.getByLabelText('Enharmonic preference')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Capo frets'), { target: { value: '2' } })
    fireEvent.click(toggleBtn)
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByLabelText('Original concert key')).toBeNull()
    expect(screen.getByText('Capo 2')).toBeTruthy()
    expect(toggleBtn.textContent?.trim()).toBe('Music & Chords (Stage)')
  })

  it('renders collapsed summary badges outside the toggle button for Display override, Key, Capo, BPM, and time signature', () => {
    const doc = emptySongEditorDocument({ songId: 's-1', title: 'Test Song' })
    doc.structure.version.meta = {
      originalKey: 'G',
      defaultKey: 'A',
      tempoBpm: 84,
      timeSignature: '6/8'
    }
    const projection = { ...defaultProjectionState(), displayKey: 'C', capo: 3 }

    render(
      <SongMusicControls
        document={doc}
        projection={projection}
        onDispatch={jest.fn()}
        onProjectionChange={jest.fn()}
      />
    )

    const toggleBtn = screen.getByRole('button', { name: 'Music & Chords (Stage)' })
    const summary = screen.getByTestId('song-music-controls-summary')
    expect(toggleBtn.contains(summary)).toBe(false)
    expect(summary.textContent).toContain('Key: A')
    expect(summary.textContent).toContain('Display: C')
    expect(summary.textContent).toContain('Capo 3')
    expect(summary.textContent).toContain('84 BPM')
    expect(summary.textContent).toContain('6/8')
  })

  it('saves edited Title, Artist, Composer, Tags, and lyrics via Save Song', async () => {
    const saveContentVersion = jest
      .fn()
      .mockResolvedValue({ success: true, data: { versionId: 'ver-99' } })
    const { listModels: saveListModels } = installBaseMockApi({ saveContentVersion })
    const onSave = jest.fn().mockResolvedValue(undefined)

    render(<SongEditor song={null} onSave={onSave} onCancel={jest.fn()} />)
    await waitFor(() => expect(saveListModels).toHaveBeenCalled())

    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'Great Is Thy Faithfulness' }
    })
    fireEvent.change(screen.getByLabelText('Artist'), { target: { value: 'Thomas Chisholm' } })
    fireEvent.change(screen.getByLabelText('Composer'), { target: { value: 'William Runyan' } })
    fireEvent.change(screen.getByLabelText('Tags (comma-separated)'), {
      target: { value: 'Hymn, Classic' }
    })

    const textarea = screen.getByLabelText('Bulk lyrics paste field') as HTMLTextAreaElement
    fireEvent.change(textarea, {
      target: { value: '[verse]\nMorning by morning new mercies I see' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply lyrics' }))
    fireEvent.click(screen.getByRole('button', { name: /Save Song/i }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(saveContentVersion).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Great Is Thy Faithfulness',
        artist: 'Thomas Chisholm',
        composer: 'William Runyan',
        tags: ['Hymn', 'Classic'],
        createIfMissing: true
      })
    )
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Great Is Thy Faithfulness',
        artist: 'Thomas Chisholm',
        composer: 'William Runyan'
      }),
      ['Hymn', 'Classic'],
      expect.objectContaining({ usedContentVersion: true, versionId: 'ver-99' })
    )
  })

  it('keeps focus and newer edits when a delayed save adopts the library ID in the real document panel', async () => {
    let release!: () => void
    const saveContentVersion = jest.fn(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ success: true, data: { versionId: 'v1' } })
        })
    )
    installBaseMockApi({ saveContentVersion })
    const original = useSongStore.getState().fetchSongs
    useSongStore.setState({ fetchSongs: jest.fn().mockResolvedValue(undefined) })
    const id = await useDocumentWorkspaceStore
      .getState()
      .openDocument({ kind: 'song', unsavedToken: 'delayed-song' })
    const view = render(
      <ToastProvider>
        <SongDocumentPanel panelId={documentPanelIdForSession(id)} />
      </ToastProvider>
    )
    try {
      const title = screen.getByLabelText('Title *')
      fireEvent.change(title, { target: { value: 'Original' } })
      title.focus()
      let pending!: Promise<boolean>
      act(() => {
        pending = getSongEditorHandle(id)!.save()
      })
      fireEvent.change(title, { target: { value: 'Edited while saving' } })
      await act(async () => {
        release()
        await pending
      })
      expect(await pending).toBe(false)
      expect(useDocumentWorkspaceStore.getState().sessions[id].resourceRef.resourceId).toBeTruthy()
      expect(useDocumentWorkspaceStore.getState().sessions[id].isDirty).toBe(true)
      expect(title).toHaveFocus()
      expect(screen.getByLabelText('Title *')).toHaveValue('Edited while saving')
      expect(saveContentVersion).toHaveBeenCalledTimes(1)
    } finally {
      view.unmount()
      useSongStore.setState({ fetchSongs: original })
    }
  })

  it('serializes a delayed new song save and leaves newer changes dirty', async () => {
    let release!: () => void
    const saveContentVersion = jest.fn(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ success: true, data: { versionId: 'v1' } })
        })
    )
    installBaseMockApi({ saveContentVersion })
    const editor = createRef<SongEditorRef>()
    const onSave = jest.fn()
    render(<SongEditor ref={editor} song={null} onSave={onSave} onCancel={jest.fn()} />)
    const field = screen.getByLabelText('Title *')
    fireEvent.change(field, { target: { value: 'Original' } })
    let pending!: Promise<boolean>
    act(() => {
      pending = editor.current!.save()
    })
    expect(await editor.current!.save()).toBe(false)
    expect(saveContentVersion).toHaveBeenCalledTimes(1)
    expect(field.closest('[inert]')).toBeNull()
    fireEvent.change(field, { target: { value: 'Newer' } })
    await act(async () => {
      release()
      await pending
    })
    expect(editor.current?.isDirty()).toBe(true)
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(field).toHaveValue('Newer')
  })

  it('tracks a pasted draft as unsaved and persists it directly with typed comma-separated tags', async () => {
    const editor = createRef<SongEditorRef>()
    const onSave = jest.fn()
    const user = userEvent.setup()
    render(<SongEditor ref={editor} song={null} onSave={onSave} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText('Bulk lyrics paste field'), {
      target: { value: '[verse]\nMorning light' }
    })
    expect(editor.current?.getCommandState().canSave).toBe(true)
    expect(editor.current?.isDirty()).toBe(true)
    await user.click(screen.getByText('Artist, composer & tags'))
    await user.type(screen.getByLabelText('Tags (comma-separated)'), 'Hymn, Praise')
    await user.click(screen.getByRole('button', { name: 'Save Song' }))
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ lyrics: expect.stringContaining('Morning light') }),
        ['Hymn', 'Praise'],
        expect.objectContaining({ usedContentVersion: true })
      )
    )
    expect(editor.current?.isDirty()).toBe(false)
  })

  it('reflects structured edits in the paste field and restores them on discard', async () => {
    render(<SongEditor song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())
    const field = screen.getByLabelText('Bulk lyrics paste field') as HTMLTextAreaElement
    fireEvent.change(field, { target: { value: '[verse]\nFirst' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply lyrics' }))
    fireEvent.change(screen.getByLabelText('Lyric line 1'), { target: { value: 'Revised' } })
    expect(field.value).toContain('Revised')
    fireEvent.change(field, { target: { value: 'Unfinished' } })
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }))
    expect(field.value).toContain('Revised')
  })

  it('anchors chords at the selected word even after the music button takes focus', async () => {
    const user = userEvent.setup()
    render(<SongEditor song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText('Bulk lyrics paste field'), {
      target: { value: '[verse]\nMorning light' }
    })
    await user.click(screen.getByRole('button', { name: 'Apply lyrics' }))
    const line = screen.getByLabelText('Lyric line 1') as HTMLInputElement
    await user.click(line)
    line.setSelectionRange(8, 8)
    await user.click(screen.getByLabelText('Add chord at caret'))
    await user.type(screen.getByLabelText('New chord symbol'), 'Am{Enter}')
    expect(screen.getByRole('button', { name: /Edit chord Am/ }).textContent).toContain('light')
  })

  it('supports header and imperative ref undo/redo while keeping bulkLyricsDraft in sync', async () => {
    const editorRef = createRef<SongEditorRef>()
    render(<SongEditor ref={editorRef} song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
    await waitFor(() => expect(listModels).toHaveBeenCalled())

    const undoBtn = screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement
    const redoBtn = screen.getByRole('button', { name: 'Redo' }) as HTMLButtonElement
    const textarea = screen.getByLabelText('Bulk lyrics paste field') as HTMLTextAreaElement

    expect(undoBtn.disabled).toBe(true)

    fireEvent.change(textarea, { target: { value: '[verse]\nLine one\nLine two' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply lyrics' }))
    expect(screen.getByLabelText('Verse 1 section')).toBeTruthy()
    expect(undoBtn.disabled).toBe(false)

    // Imperative ref undo + redo syncs bulkLyricsDraft
    let didUndo = false
    act(() => {
      didUndo = editorRef.current?.undo() ?? false
    })
    expect(didUndo).toBe(true)
    expect(textarea.value).toBe('')
    expect(screen.queryByLabelText('Verse 1 section')).toBeNull()

    let didRedo = false
    act(() => {
      didRedo = editorRef.current?.redo() ?? false
    })
    expect(didRedo).toBe(true)
    expect(textarea.value).toContain('Line one')
    expect(screen.getByLabelText('Verse 1 section')).toBeTruthy()

    // Header button undo + redo
    fireEvent.click(undoBtn)
    expect(textarea.value).toBe('')
    expect(redoBtn.disabled).toBe(false)

    fireEvent.click(redoBtn)
    expect(textarea.value).toContain('Line one')
  })

  it('shows collapsed summary badges when a loaded song has stage key/tempo metadata set', async () => {
    const structure = buildPersistedStructureFromLyrics({
      songId: 'song-1',
      lyrics: 'Amazing grace\nHow sweet the sound',
      verseArrangement: null
    })
    structure.version.meta = {
      originalKey: 'G',
      defaultKey: 'A',
      tempoBpm: 72,
      timeSignature: '4/4'
    }

    const { listModels: songListModels } = installBaseMockApi({
      getStructure: jest.fn().mockResolvedValue({ success: true, data: structure })
    })

    const song: SongWithTags = {
      id: 'song-1',
      title: 'Amazing Grace',
      artist: 'John Newton',
      composer: null,
      lyrics: 'Amazing grace\nHow sweet the sound',
      verseArrangement: null,
      isFavorite: false,
      usageCount: 0,
      lastUsedAt: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      tags: []
    }

    render(<SongEditor song={song} onSave={jest.fn()} onCancel={jest.fn()} />)

    await waitFor(() => {
      expect(songListModels).toHaveBeenCalled()
      expect(screen.getByText('Key: A')).toBeTruthy()
    })
    expect(screen.getByText('72 BPM')).toBeTruthy()
    expect(screen.getByText('4/4')).toBeTruthy()
  })
})

it('explains unavailable tools and rechecks without losing the recording URL', async () => {
  installBaseMockApi()
  window.api.recordingTools = jest
    .fn()
    .mockResolvedValueOnce({ youtube: false, ocr: false, ocrStatus: 'english', ffmpeg: true })
    .mockResolvedValue({ youtube: true, ocr: true, ocrStatus: 'ready', ffmpeg: true })
  render(<SongEditor song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Import lyrics' }))
  fireEvent.click(screen.getByText('Recording'))
  const field = screen.getByLabelText('Recording link (optional)')
  fireEvent.change(field, { target: { value: 'https://youtu.be/abcdefghijk' } })
  expect(await screen.findByText(/eng.traineddata/)).toBeTruthy()
  expect(screen.getByText(/YouTube needs yt-dlp/)).toBeTruthy()
  const read = screen.getByRole('button', { name: 'Read link' }) as HTMLButtonElement
  expect(read.disabled).toBe(true)
  fireEvent.change(field, { target: { value: 'https://example.com/song.srt' } })
  expect(read.disabled).toBe(false)
  fireEvent.change(field, { target: { value: 'https://youtu.be/abcdefghijk' } })
  fireEvent.click(screen.getByText('Check tools again'))
  await waitFor(() => expect(screen.queryByText(/Checking recording tools/)).toBeNull())
  expect(read.disabled).toBe(false)
  expect(screen.queryByText(/eng.traineddata/)).toBeNull()
})

it('leaves unrecognised bracket labels editable rather than silently deleting them', async () => {
  installBaseMockApi()
  render(<SongEditor song={null} onSave={jest.fn()} onCancel={jest.fn()} />)
  const field = (await screen.findByLabelText('Bulk lyrics paste field')) as HTMLTextAreaElement
  fireEvent.change(field, { target: { value: '[Instrumental]\nLight' } })
  fireEvent.click(screen.getByText('Apply lyrics'))
  expect(await screen.findByText(/Could not preserve every line/)).toBeTruthy()
  expect(field.value).toBe('[Instrumental]\nLight')
})

it('keeps a headings-only draft editable on both Apply and Save', async () => {
  installBaseMockApi()
  const onSave = jest.fn()
  render(<SongEditor song={null} onSave={onSave} onCancel={jest.fn()} />)
  const field = (await screen.findByLabelText('Bulk lyrics paste field')) as HTMLTextAreaElement
  fireEvent.change(screen.getByLabelText('Title *'), { target: { value: 'Test' } })
  fireEvent.change(field, { target: { value: 'Verse 1\nChorus' } })
  for (const name of ['Apply lyrics', 'Save Song']) {
    fireEvent.click(screen.getByRole('button', { name }))
    expect(await screen.findByText(/Add lyrics under/)).toBeTruthy()
    expect(field.value).toBe('Verse 1\nChorus')
    expect(onSave).not.toHaveBeenCalled()
  }
})

it('explains a cancelled performance conflict without asking to move a nonexistent chord', async () => {
  const lyrics = '[verse]\nNorth'
  const song: SongWithTags = {
    id: 's',
    title: 'Test',
    artist: null,
    composer: null,
    lyrics,
    verseArrangement: null,
    isFavorite: false,
    usageCount: 0,
    lastUsedAt: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    tags: []
  }
  const data = buildPersistedStructureFromLyrics({ songId: song.id, lyrics })
  data.occurrences[0].performance = { cue: 'Hold' }
  installBaseMockApi({ getStructure: jest.fn().mockResolvedValue({ success: true, data }) })
  const prompt = jest.spyOn(window, 'confirm').mockReturnValue(false)
  try {
    render(<SongEditor song={song} onSave={jest.fn()} onCancel={jest.fn()} />)
    const field = await screen.findByLabelText('Bulk lyrics paste field')
    await waitFor(() => expect(field).toHaveValue(lyrics))
    fireEvent.change(field, { target: { value: '[chorus]\nAnother song' } })
    fireEvent.click(screen.getByText('Apply lyrics'))
    expect(prompt).toHaveBeenCalledWith(expect.stringContaining('section cues'))
    expect(screen.getByText(/Review section cues/)).toBeTruthy()
    expect(screen.queryByText(/relocate the chord/)).toBeNull()
    expect(field).toHaveValue('[chorus]\nAnother song')
  } finally {
    prompt.mockRestore()
  }
})

describe('Song recovery', () => {
  it('detaches legacy drafts, rejects malformed documents and checks references', () => {
    const legacy = parseSongRecoveryDraft(
      JSON.stringify({ id: 'original', title: 'Older', lyrics: 'Verse', tags: [{ name: 'Choir' }] })
    )
    expect(legacy?.document).toMatchObject({
      songId: null,
      title: 'Older',
      projectedLyrics: 'Verse',
      tags: ['Choir']
    })
    const doc = legacy!.document
    expect(
      parseSongRecoveryDraft(JSON.stringify({ title: 'Huge', lyrics: 'x\n'.repeat(5000) }))
    ).toBeNull()
    const occurrence = doc.structure.occurrences[0]
    const arrangement = doc.structure.arrangements[0]
    occurrence.id = 'x'.repeat(10000)
    arrangement.orderedOccurrenceIds = [occurrence.id]
    expect(parseSongRecoveryDraft(serializeSongRecoveryDraft(doc, null).payload!)).toBeNull()
    doc.structure.occurrences = Array.from({ length: 2100 }, (_, i) => ({
      ...occurrence,
      id: String(i)
    }))
    arrangement.orderedOccurrenceIds = doc.structure.occurrences.map((o) => o.id)
    expect(parseSongRecoveryDraft(serializeSongRecoveryDraft(doc, null).payload!)).toBeNull()
    doc.structure.occurrences = doc.structure.occurrences.slice(0, 1)
    arrangement.orderedOccurrenceIds = ['0']
    doc.structure.lines[0].definitionId = 'dangling'
    expect(parseSongRecoveryDraft(serializeSongRecoveryDraft(doc, null).payload!)).toBeNull()
    expect(parseSongRecoveryDraft('{"version":1,"title":"Bad","document":{}}')).toBeNull()
    expect(parseSongRecoveryDraft('{"lyrics": [1]}')).toBeNull()
    expect(parseSongRecoveryDraft('{')).toBeNull()
  })

  it('restores cleared lyrics over chords, captures further edits and saves only to a fresh copy', async () => {
    const getStructure = jest.fn()
    const saveContentVersion = jest
      .fn()
      .mockResolvedValue({ success: true, data: { versionId: 'v1' } })
    installBaseMockApi({ getStructure, saveContentVersion })
    const original = useSongStore.getState().fetchSongs
    useSongStore.setState({ fetchSongs: jest.fn().mockResolvedValue(undefined) })
    const draft = applySongEditorCommand(
      emptySongEditorDocument({ songId: 'original', title: 'Choir' }),
      {
        type: 'apply_bulk_lyrics',
        lyrics: '[verse]\nFirst line'
      }
    ).doc
    const doc = applySongEditorCommand(draft, {
      type: 'insert_chord',
      lineId: draft.structure.lines[0].id,
      sourceToken: 'C',
      anchor: { kind: 'line_boundary', position: 'before' }
    }).doc
    doc.tags = ['Hymn']
    const id = 'song-recovery'
    expect(hydrateSongRecoveryDraft(id, serializeSongRecoveryDraft(doc, '').payload!)).toBe(true)
    const store = useDocumentWorkspaceStore.getState()
    await store.openDocument({ kind: 'song', sessionId: id, unsavedToken: 'recovered-' + id })
    expect(useDocumentWorkspaceStore.getState().sessions[id].isDirty).toBe(true)
    const view = render(
      <ToastProvider>
        <SongDocumentPanel panelId={documentPanelIdForSession(id)} />
      </ToastProvider>
    )
    try {
      expect(useDocumentWorkspaceStore.getState().sessions[id].commands.canSave).toBe(true)
      expect(screen.getByLabelText('Title *')).toHaveValue('Choir')
      const field = screen.getByLabelText('Bulk lyrics paste field')
      expect(field).toHaveValue('')
      expect(getStructure).not.toHaveBeenCalled()
      expect(saveContentVersion).not.toHaveBeenCalled()
      const cleared = parseSongRecoveryDraft(readDraft(id)!.payload!)
      expect(cleared?.pendingLyrics).toBe('')
      expect(cleared?.document.structure.chords[0].chord.sourceToken).toBe('C')
      expect(cleared?.document.structure.lines[0].id).not.toBe(draft.structure.lines[0].id)
      fireEvent.change(field, { target: { value: 'Edit A' } })
      fireEvent.change(field, { target: { value: 'Edit B' } })
      await act(async () => {
        expect(await store.requestClose(id)).toBe('cancelled')
      })
      const snapshot = buildDocumentRecoverySnapshot().sessions.find(
        (session) => session.sessionId === id
      )
      expect(parseSongRecoveryDraft(snapshot!.draft!.payload!)?.pendingLyrics).toBe('Edit B')
      fireEvent.change(field, { target: { value: doc.projectedLyrics } })
      fireEvent.click(screen.getByRole('button', { name: 'Save as copy' }))
      await screen.findByRole('button', { name: 'Save Song' })
      const first = saveContentVersion.mock.calls[0][0]
      expect(first.songId).not.toBe('original')
      expect(first).toMatchObject({ createIfMissing: true, tags: ['Hymn'] })
      expect(first.structure.chords[0].chord.sourceToken).toBe('C')
      expect(readDraft(id)).toBeUndefined()
      fireEvent.change(field, { target: { value: doc.projectedLyrics + '\nMore' } })
      await act(async () => {
        await getSongEditorHandle(id)!.save()
      })
      expect(saveContentVersion.mock.calls[1][0]).toMatchObject({
        songId: first.songId,
        createIfMissing: false
      })
      expect(getStructure).not.toHaveBeenCalled()
    } finally {
      view.unmount()
      store.removeSession(id)
      useSongStore.setState({ fetchSongs: original })
    }
  })
})
