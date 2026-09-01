/**
 * @jest-environment jsdom
 */
import { act } from 'react'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { WORKSPACE_USER_PRESET_MAX_COUNT } from '../../../src/shared/workspaceLayoutPresets'

const mockSettingsGet = jest.fn()
const mockSettingsUpdate = jest.fn().mockResolvedValue({ success: true })

beforeAll(() => {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      settings: {
        get: mockSettingsGet,
        update: mockSettingsUpdate
      }
    }
  })
})

const validSnapshot = {
  schemaVersion: 1 as const,
  presetOrigin: 'custom' as const,
  updatedAt: 100,
  dockview: {
    panels: { 'editor-viewer': { id: 'editor-viewer' } },
    grid: { width: 1200 }
  }
}

describe('settingsStore workspace user presets (VRS-194)', () => {
  beforeEach(() => {
    mockSettingsGet.mockReset()
    mockSettingsUpdate.mockReset()
    mockSettingsUpdate.mockResolvedValue({ success: true })
    useSettingsStore.setState({
      workspaceUserPresets: [],
      activeWorkflowPresetId: null,
      workspaceLayout: null,
      settingsHydrated: true
    })
  })

  it('saves, renames, replaces, and deletes a user preset', async () => {
    const saved = await useSettingsStore.getState().saveWorkspaceUserPreset('Sunday', validSnapshot)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(useSettingsStore.getState().workspaceUserPresets).toHaveLength(1)
    expect(useSettingsStore.getState().activeWorkflowPresetId).toBe(saved.preset.id)

    const renamed = await useSettingsStore
      .getState()
      .renameWorkspaceUserPreset(saved.preset.id, 'Sunday Morning')
    expect(renamed.ok).toBe(true)

    const nextSnapshot = { ...validSnapshot, updatedAt: 200 }
    await useSettingsStore.getState().replaceWorkspaceUserPreset(saved.preset.id, nextSnapshot)

    await useSettingsStore.getState().deleteWorkspaceUserPreset(saved.preset.id)
    expect(useSettingsStore.getState().workspaceUserPresets).toHaveLength(0)
    expect(useSettingsStore.getState().activeWorkflowPresetId).toBeNull()
    expect(mockSettingsUpdate).toHaveBeenCalled()
  })

  it('rejects duplicate preset names case-insensitively', async () => {
    await useSettingsStore.getState().saveWorkspaceUserPreset('My Layout', validSnapshot)
    const dup = await useSettingsStore
      .getState()
      .saveWorkspaceUserPreset('my layout', validSnapshot)
    expect(dup.ok).toBe(false)
    if (dup.ok) return
    expect(dup.error).toMatch(/already exists/)
  })

  it('rejects saves beyond the preset limit', async () => {
    useSettingsStore.setState({
      workspaceUserPresets: Array.from({ length: WORKSPACE_USER_PRESET_MAX_COUNT }, (_, i) => ({
        id: `p-${i}`,
        name: `Preset ${i}`,
        updatedAt: i,
        snapshot: validSnapshot
      }))
    })
    const result = await useSettingsStore
      .getState()
      .saveWorkspaceUserPreset('One more', validSnapshot)
    expect(result.ok).toBe(false)
  })

  it('sets active workflow preset id independently', async () => {
    await act(async () => {
      await useSettingsStore.getState().setActiveWorkflowPresetId('planning-editing')
    })
    expect(useSettingsStore.getState().activeWorkflowPresetId).toBe('planning-editing')
    expect(mockSettingsUpdate).toHaveBeenCalledWith({ activeWorkflowPresetId: 'planning-editing' })
  })
})
