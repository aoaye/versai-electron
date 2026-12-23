/**
 * Slide deck document panel — editor or read-only viewer per session (VRS-200).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { SlideDeckEditor, type SlideDeckEditorRef } from './SlideDeckEditor'
import { SlideEditor } from './SlideEditor'
import { useToast, Button } from '../ui'
import { parseDocumentPanelId } from '../../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../../stores/documentWorkspaceStore'
import {
  getSlideDeckActiveSlideId,
  isRecoveredSlideDeck,
  getSlideDeckConflictMessage,
  getSlideDeckForSession,
  getSlideDeckSessionModeForSession,
  reloadSlideDeckDocumentSession,
  setSlideDeckActiveSlideId
} from '../../documents/slideDeckDocumentAdapter'
import { registerSlideDeckEditorHandle } from '../../documents/slideDeckDocumentController'
import { saveSlideDeckDocumentSession, syncDeckTitle } from '../../documents/slideDeckDocumentSave'
import { convertSlideDeckToNative } from '../../documents/slideDeckDocumentConvert'
import { finalizeDocumentSessionClose } from '../../documents/documentSessionLifecycle'
import {
  isImportedSlideDeck,
  isPdfSlideDeck,
  isNativeEditableSlideDeck
} from '../../documents/slideDeckDocumentUtils'
import type { SlideInfo } from '../../../../shared/types'
import type { DocumentSessionId } from '../../../../shared/documentSession'
import { parseSlideDeckContent } from '../../utils/parseSlideDeckContent'

const CONVERT_TO_NATIVE_CONFIRM =
  'This slide deck will be converted into a native VersAI slide deck. Slide visuals are kept as backgrounds so you can edit text. Continue?'

export interface SlideDeckDocumentPanelProps {
  panelId: string
}

interface SlideDeckReadOnlyViewerProps {
  deck: SlideInfo
  sessionId: DocumentSessionId
  onConvert: () => void
}

function SlideDeckReadOnlyViewer({
  deck,
  sessionId,
  onConvert
}: SlideDeckReadOnlyViewerProps): React.JSX.Element {
  const parsed = parseSlideDeckContent(deck.content, {
    emptyFallback: { id: `slide-${deck.id}-1`, text: 'Slide 1 Content' }
  })
  const storedActiveSlideId = getSlideDeckActiveSlideId(sessionId)
  const initialSlideId =
    storedActiveSlideId && parsed.slides.some((s) => s.id === storedActiveSlideId)
      ? storedActiveSlideId
      : (parsed.slides[0]?.id ?? '')

  const [activeSlideId, setActiveSlideId] = React.useState(initialSlideId)

  const handleSelectSlide = useCallback(
    (slideId: string) => {
      setActiveSlideId(slideId)
      setSlideDeckActiveSlideId(sessionId, slideId)
    },
    [sessionId]
  )

  return (
    <SlideEditor
      slides={parsed.slides}
      activeSlideId={activeSlideId}
      liveSlideId={''}
      onSelectSlide={handleSelectSlide}
      serviceTitle={deck.title}
      isImported={isImportedSlideDeck(deck)}
      isPdf={isPdfSlideDeck(deck)}
      onConvertToNative={isImportedSlideDeck(deck) && !isPdfSlideDeck(deck) ? onConvert : undefined}
    />
  )
}

export function SlideDeckDocumentPanel({
  panelId
}: SlideDeckDocumentPanelProps): React.JSX.Element {
  const sessionId = parseDocumentPanelId(panelId)
  const session = useDocumentWorkspaceStore((s) =>
    sessionId ? (s.sessions[sessionId] ?? null) : null
  )
  const deck = sessionId ? getSlideDeckForSession(sessionId) : null
  const mode = sessionId ? getSlideDeckSessionModeForSession(sessionId) : null
  const editorRef = useRef<SlideDeckEditorRef | null>(null)
  const { toast } = useToast()
  const setSessionDirty = useDocumentWorkspaceStore((s) => s.setSessionDirty)
  const refreshSessionCommands = useDocumentWorkspaceStore((s) => s.refreshSessionCommands)
  const [deckRevisionKey, setDeckRevisionKey] = useState(0)
  const [conflictMessage, setConflictMessage] = useState<string | null>(() =>
    sessionId ? getSlideDeckConflictMessage(sessionId) : null
  )

  const handleSave = useCallback(
    async (deckId: string, deckTitle: string, deckContent: string): Promise<void> => {
      if (!sessionId) return
      const ok = await saveSlideDeckDocumentSession(
        sessionId,
        deckId,
        deckTitle,
        deckContent,
        toast
      )
      if (!ok) {
        setConflictMessage(getSlideDeckConflictMessage(sessionId))
        throw new Error('Slide deck save failed')
      }
      setConflictMessage(null)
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

  const handleConvert = useCallback(() => {
    if (!deck || !sessionId) return
    if (!window.confirm(CONVERT_TO_NATIVE_CONFIRM)) return
    void (async () => {
      if (!(await convertSlideDeckToNative(deck, { sessionId, toast }))) return
      setDeckRevisionKey((key) => key + 1)
      refreshSessionCommands(sessionId)
    })()
  }, [deck, sessionId, toast, refreshSessionCommands])

  const handleReloadDeck = useCallback(() => {
    if (!sessionId) return
    void (async () => {
      const ok = await reloadSlideDeckDocumentSession(sessionId, () =>
        window.confirm('Reload the latest deck? This discards your unsaved edits.')
      )
      if (!ok) {
        setConflictMessage(getSlideDeckConflictMessage(sessionId))
        return
      }
      const latest = getSlideDeckForSession(sessionId)
      if (latest) syncDeckTitle(sessionId, latest.title)
      setConflictMessage(null)
      setDeckRevisionKey((key) => key + 1)
      refreshSessionCommands(sessionId)
    })()
  }, [sessionId, refreshSessionCommands])

  useEffect(() => {
    if (!sessionId || mode !== 'native-editable') return

    registerSlideDeckEditorHandle(sessionId, {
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
    return () => registerSlideDeckEditorHandle(sessionId, null)
  }, [sessionId, mode, refreshSessionCommands])

  if (!sessionId || !session) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground">
        Slide deck session not found.
      </div>
    )
  }

  if (session.lifecycle === 'error') {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-2 p-4 text-sm text-destructive"
        data-document-session={sessionId}
      >
        <p>{session.errorMessage ?? 'This slide deck is unavailable.'}</p>
        <Button type="button" variant="ghost" size="sm" onClick={handleCancel}>
          Close panel
        </Button>
      </div>
    )
  }

  if (!deck) {
    return (
      <div
        className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground"
        data-document-session={sessionId}
      >
        Loading slide deck…
      </div>
    )
  }

  if (mode === 'native-editable' && isNativeEditableSlideDeck(deck)) {
    return (
      <div
        className="flex h-full min-h-0 flex-col overflow-hidden"
        data-document-session={sessionId}
      >
        {conflictMessage ? (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <span>{conflictMessage}</span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={handleReloadDeck}>
                Reload latest
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConflictMessage(null)}
              >
                Dismiss
              </Button>
            </div>
          </div>
        ) : null}
        <SlideDeckEditor
          ref={editorRef}
          key={`${sessionId}-${deckRevisionKey}`}
          sessionId={sessionId}
          recovered={isRecoveredSlideDeck(sessionId)}
          deck={deck}
          onSave={handleSave}
          onClose={handleCancel}
          onDirtyChange={handleDirtyChange}
        />
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden" data-document-session={sessionId}>
      <SlideDeckReadOnlyViewer
        key={`${deck.id}-${deckRevisionKey}`}
        deck={deck}
        sessionId={sessionId}
        onConvert={handleConvert}
      />
    </div>
  )
}
