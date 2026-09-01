import {
  assertDocumentRegistryKinds,
  isKnownDocumentComponentKey
} from '../../src/shared/documentPanels'
import { isWorkspacePanelId } from '../../src/shared/workspacePanels'
import { isDocumentPanelId } from '../../src/shared/documentSession'

describe('document vs tool panel registries (VRS-198)', () => {
  it('keeps tool and document registries distinct', () => {
    assertDocumentRegistryKinds()
    expect(isKnownDocumentComponentKey('workspace.document.song')).toBe(true)
    expect(isKnownDocumentComponentKey('workspace.service-flow')).toBe(false)
    expect(isWorkspacePanelId('editor-viewer')).toBe(true)
    expect(isDocumentPanelId('doc-sess-123')).toBe(true)
    expect(isDocumentPanelId('editor-viewer')).toBe(false)
  })
})
