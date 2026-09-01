/**
 * @jest-environment jsdom
 */
import { act } from 'react'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'
import { updateAppSettings, resetStore } from '../../../src/main/store'
import {
  BUILTIN_TEMPLATE_IDS,
  LEGACY_DISPLAY_SETTING_KEYS
} from '../../../src/shared/displayTemplates'

const mockSettingsGet = jest.fn()
const mockSettingsUpdate = jest.fn().mockResolvedValue({ success: true })

const mockStoreInstance = {
  get: jest.fn(),
  set: jest.fn()
}

jest.mock('electron-store', () => {
  return jest.fn().mockImplementation(() => mockStoreInstance)
})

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

describe('settingsStore display template migration', () => {
  beforeEach(() => {
    mockSettingsGet.mockReset()
    mockSettingsUpdate.mockReset()
    mockSettingsUpdate.mockResolvedValue({ success: true })
    mockStoreInstance.get.mockReset()
    mockStoreInstance.set.mockReset()
    resetStore()
  })

  it('clears legacy scripture keys from the stored blob after IPC structured-clone', async () => {
    mockSettingsGet.mockResolvedValue({
      success: true,
      data: {
        theme: 'system',
        language: 'en',
        autoUpdate: false,
        scriptureLayout: 'lower-third',
        scriptureFont: 'serif',
        scriptureBackground: 'black',
        scriptureBackgroundCustomColor: '#000000',
        panelStates: {
          left: { collapsed: false, sizePct: 26 },
          right: { collapsed: false, sizePct: 24 },
          bottom: { collapsed: false, sizePct: 30 }
        }
      }
    })

    await act(async () => {
      await useSettingsStore.getState().loadSettings()
    })

    expect(useSettingsStore.getState().displayTemplateAssignments.defaults.scripture).toEqual(
      expect.stringContaining('scripture-lower-third')
    )
    expect(mockSettingsUpdate).toHaveBeenCalled()
    const patch = mockSettingsUpdate.mock.calls[0][0] as Record<string, unknown>
    expect(patch.displayTemplateAssignments).toBeTruthy()
    expect(patch.clearKeys).toEqual([...LEGACY_DISPLAY_SETTING_KEYS])
    // Must not rely on undefined own props — Electron IPC drops them.
    expect('scriptureLayout' in patch).toBe(false)

    // Simulate Electron IPC: JSON/IPC serialization drops undefined own properties.
    expect('scriptureLayout' in JSON.parse(JSON.stringify({ scriptureLayout: undefined }))).toBe(
      false
    )

    // Simulate IPC round-trip then apply on main: keys must leave the stored blob.
    mockStoreInstance.get.mockReturnValue({
      theme: 'system',
      language: 'en',
      autoUpdate: false,
      scriptureLayout: 'lower-third',
      scriptureFont: 'serif',
      scriptureBackground: 'black',
      scriptureBackgroundCustomColor: '#000000',
      panelStates: {
        left: { collapsed: false, sizePct: 26 },
        right: { collapsed: false, sizePct: 24 },
        bottom: { collapsed: false, sizePct: 30 }
      }
    })
    const afterIpc = JSON.parse(JSON.stringify(patch)) as Record<string, unknown>
    expect(afterIpc.clearKeys).toEqual([...LEGACY_DISPLAY_SETTING_KEYS])
    updateAppSettings(afterIpc as never)
    const written = mockStoreInstance.set.mock.calls.at(-1)![1] as Record<string, unknown>
    for (const key of LEGACY_DISPLAY_SETTING_KEYS) {
      expect(key in written).toBe(false)
    }
    expect('clearKeys' in written).toBe(false)
  })

  it('does not re-force scripture assignment when legacy keys are already gone', async () => {
    mockSettingsGet.mockResolvedValue({
      success: true,
      data: {
        theme: 'system',
        language: 'en',
        autoUpdate: false,
        displayTemplates: [],
        displayTemplateAssignments: {
          defaults: { scripture: BUILTIN_TEMPLATE_IDS.scriptureFullscreen }
        },
        panelStates: {
          left: { collapsed: false, sizePct: 26 },
          right: { collapsed: false, sizePct: 24 },
          bottom: { collapsed: false, sizePct: 30 }
        }
      }
    })

    await act(async () => {
      await useSettingsStore.getState().loadSettings()
    })

    expect(useSettingsStore.getState().displayTemplateAssignments.defaults.scripture).toBe(
      BUILTIN_TEMPLATE_IDS.scriptureFullscreen
    )
    const patch = mockSettingsUpdate.mock.calls[0]?.[0] as Record<string, unknown> | undefined
    expect(patch?.clearKeys).toBeUndefined()
    expect(patch && 'scriptureLayout' in patch).toBeFalsy()
  })
})
