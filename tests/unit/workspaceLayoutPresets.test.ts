import { normalizeWorkspaceLayoutSnapshot } from '../../src/shared/workspaceLayoutSnapshot'
import {
  BUILTIN_WORKFLOW_PRESET_IDS,
  createBuiltinWorkflowLayoutSnapshot,
  findPresetNameConflict,
  isWorkspaceLayoutBuiltinMarker,
  normalizePresetName,
  normalizeWorkspaceUserPresets
} from '../../src/shared/workspaceLayoutPresets'

describe('workspaceLayoutPresets (VRS-194)', () => {
  it.each(BUILTIN_WORKFLOW_PRESET_IDS)(
    'restores persisted %s through settings validation',
    (id) => {
      const snapshot = createBuiltinWorkflowLayoutSnapshot(id)
      expect(normalizeWorkspaceLayoutSnapshot(snapshot)?.dockview).toEqual(snapshot.dockview)
      expect(
        normalizeWorkspaceLayoutSnapshot({
          ...snapshot,
          dockview: { ...snapshot.dockview, version: 999 }
        })
      ).toBeNull()
    }
  )
  it('creates builtin marker snapshots', () => {
    const snap = createBuiltinWorkflowLayoutSnapshot('planning-editing', 100)
    expect(snap.presetOrigin).toBe('default')
    expect(isWorkspaceLayoutBuiltinMarker(snap.dockview)).toBe(true)
    if (isWorkspaceLayoutBuiltinMarker(snap.dockview)) {
      expect(snap.dockview.__versaiBuiltinPreset).toBe('planning-editing')
    }
  })

  it('normalizes preset names and detects conflicts case-insensitively', () => {
    expect(normalizePresetName('  My Layout  ')).toBe('My Layout')
    expect(normalizePresetName('')).toBeNull()
    const presets = normalizeWorkspaceUserPresets([
      {
        id: 'a',
        name: 'Sunday',
        updatedAt: 1,
        snapshot: {
          schemaVersion: 1,
          presetOrigin: 'custom',
          updatedAt: 1,
          dockview: {
            panels: { 'editor-viewer': { id: 'editor-viewer' } },
            grid: {}
          }
        }
      }
    ])
    expect(findPresetNameConflict('sunday', presets)).toBeTruthy()
    expect(findPresetNameConflict('Sunday', presets, 'a')).toBeUndefined()
  })

  it('lists all built-in workflow preset ids', () => {
    expect(BUILTIN_WORKFLOW_PRESET_IDS).toEqual([
      'default-live',
      'planning-editing',
      'scripture',
      'media',
      'run-show',
      'compact',
      'service-review'
    ])
  })
})
