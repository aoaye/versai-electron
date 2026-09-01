import {
  DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION,
  createEmptyDocumentSessionSnapshot,
  layoutContainsForbiddenDocumentContent,
  normalizeDocumentSessionSnapshot,
  normalizeRestorableDocumentDescriptor
} from '../../src/shared/documentSessionSnapshot'
import { normalizeWorkspaceLayoutSnapshot } from '../../src/shared/workspaceLayoutSnapshot'

describe('documentSessionSnapshot (VRS-198)', () => {
  it('normalizes valid descriptors and rejects malformed entries', () => {
    const ok = normalizeRestorableDocumentDescriptor({
      schemaVersion: DOCUMENT_SESSION_SNAPSHOT_SCHEMA_VERSION,
      sessionId: 'sess-1',
      kind: 'song',
      title: 'My Song',
      resourceRef: { kind: 'song', resourceId: 'r1' },
      updatedAt: 100
    })
    expect(ok?.sessionId).toBe('sess-1')

    expect(normalizeRestorableDocumentDescriptor({ schemaVersion: 99 })).toBeNull()
    expect(normalizeRestorableDocumentDescriptor(null)).toBeNull()
  })

  it('normalizes session snapshots', () => {
    const snap = normalizeDocumentSessionSnapshot({
      schemaVersion: 1,
      descriptors: [
        {
          schemaVersion: 1,
          sessionId: 'sess-2',
          kind: 'slide-deck',
          title: 'Deck',
          resourceRef: { kind: 'slide-deck', unsavedToken: 'draft-1' },
          updatedAt: 5
        }
      ]
    })
    expect(snap?.descriptors).toHaveLength(1)
    expect(createEmptyDocumentSessionSnapshot().descriptors).toEqual([])
  })

  it('rejects layout payloads with forbidden document content', () => {
    expect(
      layoutContainsForbiddenDocumentContent({
        documentSessions: {
          descriptors: [{ lyrics: 'secret' }]
        }
      })
    ).toBe(true)

    expect(
      normalizeWorkspaceLayoutSnapshot({
        schemaVersion: 1,
        presetOrigin: 'custom',
        updatedAt: 1,
        dockview: {
          panels: {
            'editor-viewer': { id: 'editor-viewer' }
          }
        },
        documentBindings: [
          {
            sessionId: 'sess-x',
            dockviewPanelId: 'doc-sess-x',
            kind: 'song',
            componentKey: 'workspace.document.unknown'
          }
        ]
      })
    ).toBeNull()
  })

  it('accepts layout snapshots with valid document bindings', () => {
    const snap = normalizeWorkspaceLayoutSnapshot({
      schemaVersion: 1,
      presetOrigin: 'custom',
      updatedAt: 1,
      dockview: {
        panels: {
          'editor-viewer': { id: 'editor-viewer' }
        }
      },
      documentBindings: [
        {
          sessionId: 'sess-y',
          dockviewPanelId: 'doc-sess-y',
          kind: 'song',
          componentKey: 'workspace.document.song'
        }
      ],
      documentSessions: {
        schemaVersion: 1,
        descriptors: [
          {
            schemaVersion: 1,
            sessionId: 'sess-y',
            kind: 'song',
            title: 'Song Y',
            resourceRef: { kind: 'song', resourceId: 'y' },
            updatedAt: 2
          }
        ]
      }
    })
    expect(snap?.documentBindings?.[0]?.componentKey).toBe('workspace.document.song')
    expect(snap?.documentSessions?.descriptors).toHaveLength(1)
  })
})
