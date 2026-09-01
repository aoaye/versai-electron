import { act, renderHook } from '@testing-library/react'
import { useOutputPayloadSync } from '../../../src/renderer/src/outputs/useOutputPayloadSync'
import { useOutputStore } from '../../../src/renderer/src/stores/outputStore'
import { useServiceFlowStore } from '../../../src/renderer/src/stores/serviceFlowStore'
import { usePresentationStore } from '../../../src/renderer/src/stores/presentationStore'
import { BUILTIN_TEMPLATE_IDS } from '../../../src/shared/displayTemplates'

function stubApi(): {
  audience: { sendSyncPayload: jest.Mock }
  stage: { sendSyncPayload: jest.Mock; sendRouteSyncPayload: jest.Mock }
  stream: { sendSyncPayload: jest.Mock }
} {
  const audience = { sendSyncPayload: jest.fn() }
  const stage = { sendSyncPayload: jest.fn(), sendRouteSyncPayload: jest.fn() }
  const stream = { sendSyncPayload: jest.fn() }
  window.api = {
    audience,
    stage,
    stream
  } as unknown as typeof window.api
  return { audience, stage, stream }
}

describe('useOutputPayloadSync', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    stubApi()
  })

  it('sends builder payloads on mount, store ticks, and a flow-store tick', () => {
    const api = stubApi()
    const { unmount } = renderHook(() => useOutputPayloadSync())

    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(1)
    expect(api.stage.sendSyncPayload).toHaveBeenCalledTimes(1)
    expect(api.stream.sendSyncPayload).toHaveBeenCalledTimes(1)
    expect(api.audience.sendSyncPayload.mock.calls[0][0]).toEqual(
      expect.objectContaining({ isBlackout: false, isClear: false })
    )

    act(() => {
      useOutputStore.getState().setBlackout(true)
    })
    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(2)
    expect(api.audience.sendSyncPayload.mock.calls[1][0].isBlackout).toBe(true)

    act(() => {
      useServiceFlowStore.getState().setActiveId('item-1')
    })
    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(3)

    unmount()
    const afterUnmount = api.audience.sendSyncPayload.mock.calls.length
    act(() => {
      useOutputStore.getState().setBlackout(false)
    })
    expect(api.audience.sendSyncPayload).toHaveBeenCalledTimes(afterUnmount)
  })

  it('threads live ProjectItem.type into payload template resolution', () => {
    const api = stubApi()
    act(() => {
      useServiceFlowStore.setState({
        items: [{ id: 'song-live', title: 'Hymn', type: 'song' }],
        liveId: 'song-live',
        activeId: 'song-live'
      })
      usePresentationStore.setState({
        liveSlideId: 'song-live-1',
        liveSlides: [{ id: 'song-live-1', text: 'Amazing grace' }]
      })
    })

    renderHook(() => useOutputPayloadSync())

    const payload = api.audience.sendSyncPayload.mock.calls[0][0]
    // Default song audience assignment is presentationFullscreen
    expect(payload.template.id).toBe(BUILTIN_TEMPLATE_IDS.presentationFullscreen)
  })
})
