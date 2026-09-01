/**
 * Document panel host — routes to real editors by kind (VRS-199 / VRS-200).
 */

import React from 'react'
import { parseDocumentPanelId } from '../../../shared/documentSession'
import { useDocumentWorkspaceStore } from '../stores/documentWorkspaceStore'
import { SongDocumentPanel } from '../components/workspace/SongDocumentPanel'
import { SlideDeckDocumentPanel } from '../components/workspace/SlideDeckDocumentPanel'

export interface DocumentPanelHostProps {
  panelId: string
}

export function DocumentPanelHost({ panelId }: DocumentPanelHostProps): React.JSX.Element {
  const sessionId = parseDocumentPanelId(panelId)
  const session = useDocumentWorkspaceStore((s) =>
    sessionId ? (s.sessions[sessionId] ?? null) : null
  )

  if (!session) {
    return (
      <div
        className="flex h-full items-center justify-center p-4 text-sm text-muted-foreground"
        data-document-panel={panelId}
        data-testid={`document-panel-${panelId}`}
      >
        Document session not found.
      </div>
    )
  }

  if (session.kind === 'song') {
    return <SongDocumentPanel panelId={panelId} />
  }

  if (session.kind === 'slide-deck') {
    return <SlideDeckDocumentPanel panelId={panelId} />
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden bg-background p-4"
      data-document-panel={panelId}
      data-document-session={session.id}
      data-document-kind={session.kind}
      data-testid={`document-panel-${panelId}`}
    >
      <div className="text-sm font-medium">{session.title}</div>
      {session.lifecycle === 'loading' ? (
        <p className="mt-2 text-xs text-muted-foreground">Loading…</p>
      ) : null}
      {session.lifecycle === 'error' ? (
        <p className="mt-2 text-xs text-destructive">{session.errorMessage}</p>
      ) : null}
    </div>
  )
}
