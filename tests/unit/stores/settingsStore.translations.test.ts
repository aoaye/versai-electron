/**
 * @jest-environment jsdom
 */
import { act } from 'react'
import { useSettingsStore } from '../../../src/renderer/src/stores/settingsStore'

const mockSettingsUpdate = jest.fn().mockResolvedValue({ success: true })

beforeAll(() => {
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      settings: {
        get: jest.fn(),
        update: mockSettingsUpdate
      }
    }
  })
})

describe('settingsStore translation selection', () => {
  beforeEach(() => {
    mockSettingsUpdate.mockClear()
    act(() => {
      useSettingsStore.setState({
        primaryTranslationId: 'KJV',
        secondaryTranslationId: 'ESV'
      })
    })
  })

  it('persists primary translation through settings.update', async () => {
    await act(async () => {
      await useSettingsStore.getState().setPrimaryTranslation('NIV', ['KJV', 'NIV', 'ESV'])
    })
    expect(useSettingsStore.getState().primaryTranslationId).toBe('NIV')
    expect(mockSettingsUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ primaryTranslationId: 'NIV' })
    )
  })

  it('swaps primary and secondary in one action', async () => {
    await act(async () => {
      await useSettingsStore.getState().swapTranslations(['KJV', 'ESV'])
    })
    expect(useSettingsStore.getState().primaryTranslationId).toBe('ESV')
    expect(useSettingsStore.getState().secondaryTranslationId).toBe('KJV')
    expect(mockSettingsUpdate).toHaveBeenCalledWith({
      primaryTranslationId: 'ESV',
      secondaryTranslationId: 'KJV'
    })
  })

  it('clears secondary when it is uninstalled', async () => {
    await act(async () => {
      await useSettingsStore.getState().reconcileTranslations(['KJV'])
    })
    expect(useSettingsStore.getState().primaryTranslationId).toBe('KJV')
    expect(useSettingsStore.getState().secondaryTranslationId).toBeNull()
  })

  it('promotes a remaining translation when primary is uninstalled', async () => {
    act(() => {
      useSettingsStore.setState({
        primaryTranslationId: 'NASB',
        secondaryTranslationId: 'ESV'
      })
    })
    await act(async () => {
      await useSettingsStore.getState().reconcileTranslations(['ESV', 'KJV'])
    })
    expect(useSettingsStore.getState().primaryTranslationId).toBe('ESV')
    expect(useSettingsStore.getState().secondaryTranslationId).toBeNull()
  })
})
