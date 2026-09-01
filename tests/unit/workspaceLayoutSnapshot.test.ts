import {
  WORKSPACE_LAYOUT_MAX_BYTES,
  WORKSPACE_LAYOUT_SCHEMA_VERSION,
  createDefaultWorkspaceLayoutSnapshot,
  isLegacyMigrationDockview,
  migrateLegacyWorkspaceLayout,
  normalizeWorkspaceLayoutSnapshot,
  resolveWorkspaceLayoutInput,
  workspaceLayoutSnapshotsEqual
} from '../../src/shared/workspaceLayoutSnapshot'
import { DEFAULT_PANEL_STATES } from '../../src/shared/panelStates'

describe('workspaceLayoutSnapshot (VRS-193)', () => {
  it('creates a default snapshot at schema v1', () => {
    const snap = createDefaultWorkspaceLayoutSnapshot({ grid: true }, 1000)
    expect(snap.schemaVersion).toBe(WORKSPACE_LAYOUT_SCHEMA_VERSION)
    expect(snap.presetOrigin).toBe('default')
    expect(snap.updatedAt).toBe(1000)
  })

  it('rejects null, non-objects, future versions, and oversized payloads', () => {
    expect(normalizeWorkspaceLayoutSnapshot(null)).toBeNull()
    expect(normalizeWorkspaceLayoutSnapshot('x')).toBeNull()
    expect(
      normalizeWorkspaceLayoutSnapshot({
        schemaVersion: 99,
        presetOrigin: 'default',
        updatedAt: 1,
        dockview: { panels: { 'editor-viewer': {} } }
      })
    ).toBeNull()

    const huge = {
      schemaVersion: 1,
      presetOrigin: 'default',
      updatedAt: 1,
      dockview: { panels: { 'editor-viewer': { pad: 'x'.repeat(WORKSPACE_LAYOUT_MAX_BYTES) } } }
    }
    expect(normalizeWorkspaceLayoutSnapshot(huge)).toBeNull()
  })

  it('accepts a Dockview-like payload that includes the required editor', () => {
    const snap = normalizeWorkspaceLayoutSnapshot({
      schemaVersion: 1,
      presetOrigin: 'custom',
      updatedAt: 42,
      dockview: {
        panels: {
          'editor-viewer': { id: 'editor-viewer' },
          'service-flow': { id: 'service-flow' }
        },
        grid: { root: {}, width: 1200, height: 800 }
      },
      floating: [{ groupId: 'g1', x: 10, y: 20, width: 300, height: 200 }]
    })
    expect(snap?.presetOrigin).toBe('custom')
    expect(snap?.floating?.[0]?.groupId).toBe('g1')
  })

  it('rejects snapshots missing editor-viewer', () => {
    expect(
      normalizeWorkspaceLayoutSnapshot({
        schemaVersion: 1,
        presetOrigin: 'custom',
        updatedAt: 1,
        dockview: { panels: { 'service-flow': {} } }
      })
    ).toBeNull()
  })

  it('migrates legacy panelStates and leftPanelOrder into a migration marker', () => {
    const migrated = migrateLegacyWorkspaceLayout({
      panelStates: {
        left: { collapsed: true, sizePct: 20 },
        right: { collapsed: false, sizePct: 30 },
        bottom: { collapsed: false, sizePct: 25 }
      },
      leftPanelOrder: ['library-browser', 'service-flow', 'live-transcript'],
      liveTranscriptVisible: false,
      nowMs: 55
    })
    expect(migrated.presetOrigin).toBe('migrated-legacy')
    expect(migrated.updatedAt).toBe(55)
    expect(isLegacyMigrationDockview(migrated.dockview)).toBe(true)
    if (isLegacyMigrationDockview(migrated.dockview)) {
      expect(migrated.dockview.panelStates.left.collapsed).toBe(true)
      expect(migrated.dockview.leftPanelOrder[0]).toBe('library-browser')
      expect(migrated.dockview.liveTranscriptVisible).toBe(false)
    }
    expect(normalizeWorkspaceLayoutSnapshot(migrated)).not.toBeNull()
  })

  it('migration fills missing left-panel ids and normalizes boolean legacy panes', () => {
    const migrated = migrateLegacyWorkspaceLayout({
      panelStates: { leftCollapsed: true },
      leftPanelOrder: ['service-flow']
    })
    expect(isLegacyMigrationDockview(migrated.dockview)).toBe(true)
    if (isLegacyMigrationDockview(migrated.dockview)) {
      expect(migrated.dockview.leftPanelOrder).toEqual([
        'service-flow',
        'library-browser',
        'live-transcript'
      ])
      expect(migrated.dockview.panelStates.left.collapsed).toBe(true)
      expect(migrated.dockview.panelStates.left.sizePct).toBe(DEFAULT_PANEL_STATES.left.sizePct)
    }
  })

  it('compares snapshots by JSON equality', () => {
    const a = createDefaultWorkspaceLayoutSnapshot({ panels: { 'editor-viewer': {} } }, 1)
    const b = createDefaultWorkspaceLayoutSnapshot({ panels: { 'editor-viewer': {} } }, 1)
    expect(workspaceLayoutSnapshotsEqual(a, b)).toBe(true)
    expect(workspaceLayoutSnapshotsEqual(a, { ...b, updatedAt: 2 })).toBe(false)
  })

  it('resolves absent vs valid vs invalid without conflating missing and corrupt', () => {
    expect(resolveWorkspaceLayoutInput(null).kind).toBe('absent')
    expect(resolveWorkspaceLayoutInput(undefined).kind).toBe('absent')

    const valid = resolveWorkspaceLayoutInput({
      schemaVersion: 1,
      presetOrigin: 'custom',
      updatedAt: 1,
      dockview: { panels: { 'editor-viewer': {} }, grid: {} }
    })
    expect(valid.kind).toBe('valid')

    const future = resolveWorkspaceLayoutInput({
      schemaVersion: 99,
      presetOrigin: 'custom',
      updatedAt: 1,
      dockview: { panels: { 'editor-viewer': {} } }
    })
    expect(future.kind).toBe('invalid')
    if (future.kind === 'invalid') {
      expect(future.reason).toBe('future-schema')
    }
  })
})
