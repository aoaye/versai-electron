/**
 * Song document panel — one SongEditor per session (VRS-199).
 */

import React, { useCallback, useEffect, useRef } from 'react'
import { SongEditor, type SongEditorRef } from './SongEditor'
import { useToast, Button } from '../ui'
import { parseDocumentPanelId } from '../../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../../stores/documentWorkspaceStore'
import {
  getRecoveredSong,
  getSongForSession,
  isSongSessionNew
} from '../../documents/songDocumentAdapter'
import { registerSongEditorHandle } from '../../documents/songDocumentController'
import { saveSongDocumentSession } from '../../documents/songDocumentSave'
import { finalizeDocumentSessionClose } from '../../documents/documentSessionLifecycle'
import { useSongStore } from '../../stores/songStore'

export interface SongDocumentPanelProps {
  panelId: string
}

export function SongDocumentPanel({ panelId }: SongDocumentPanelProps): React.JSX.Element {
  const sessionId = parseDocumentPanelId(panelId)
  const session = useDocumentWorkspaceStore((s) =>
    sessionId ? (s.sessions[sessionId] ?? null) : null
  )
  const song = sessionId ? getSongForSession(sessionId) : null
  const isNew = sessionId ? isSongSessionNew(sessionId) : true
  const editorRef = useRef<SongEditorRef | null>(null)
  const { toast } = useToast()
  const setSessionDirty = useDocumentWorkspaceStore((s) => s.setSessionDirty)
  const refreshSessionCommands = useDocumentWorkspaceStore((s) => s.refreshSessionCommands)

  const handleSave = useCallback(
    async (
      songData: Parameters<React.ComponentProps<typeof SongEditor>['onSave']>[0],
      tags: string[],
      options?: { songId: string; usedContentVersion: boolean; versionId?: string | null }
    ): Promise<void> => {
      if (
        !sessionId ||
        !(await saveSongDocumentSession(sessionId, songData, tags, options, toast))
      ) {
        throw new Error('Song save failed')
      }
      refreshSessionCommands(sessionId)
    },
    [sessionId, toast, refreshSessionCommands]
  )

  const handleDirtyChange = useCallback(
    (dirty: boolean) => {
      if (!sessionId) return
      setSessionDirty(sessionId, dirty)
      refreshSessionCommands(sessionId)
    },
    [sessionId, setSessionDirty, refreshSessionCommands]
  )

  const handleCancel = useCallback(() => {
    if (!sessionId) return
    void (async () => {
      const store = useDocumentWorkspaceStore.getState()
      const decision = await store.requestClose(sessionId)
      if (decision !== 'cancelled') finalizeDocumentSessionClose(sessionId, decision)
    })()
  }, [sessionId])

  const handleDelete = useCallback(
    async (id: string): Promise<void> => {
      const success = await useSongStore.getState().deleteSong(id)
      if (!success) {
        toast('Failed to delete song', 'danger')
        return
      }
      toast('Song deleted successfully', 'success')
      if (sessionId) finalizeDocumentSessionClose(sessionId, 'discarded')
    },
    [sessionId, toast]
  )

  useEffect(() => {
    if (!sessionId) return

    registerSongEditorHandle(sessionId, {
      save: async () => editorRef.current?.save() ?? false,
      undo: () => {
        const ok = editorRef.current?.undo() ?? false
        refreshSessionCommands(sessionId)
        return ok
      },
      redo: () => {
        const ok = editorRef.current?.redo() ?? false
        refreshSessionCommands(sessionId)
        return ok
      },
      isDirty: () => editorRef.current?.isDirty() ?? false,
      getCommandState: () =>
        editorRef.current?.getCommandState() ?? {
          canSave: false,
          canUndo: false,
          canRedo: false
        }
    })

    refreshSessionCommands(sessionId)
    return () => registerSongEditorHandle(sessionId, null)
  }, [sessionId, refreshSessionCommands])

  if (!sessionId || !session) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground">
        Song session not found.
      </div>
    )
  }

  if (session.lifecycle === 'error') {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-2 p-4 text-sm text-destructive"
        data-document-session={sessionId}
      >
        <p>{session.errorMessage ?? 'This song is unavailable.'}</p>
        <Button type="button" variant="ghost" size="sm" onClick={handleCancel}>
          Close panel
        </Button>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden" data-document-session={sessionId}>
      <SongEditor
        ref={editorRef}
        key={sessionId}
        sessionId={sessionId}
        recovered={getRecoveredSong(sessionId)}
        song={isNew ? null : song}
        onSave={handleSave}
        onCancel={handleCancel}
        onDelete={song ? handleDelete : undefined}
        onDirtyChange={handleDirtyChange}
      />
    </div>
  )
}
