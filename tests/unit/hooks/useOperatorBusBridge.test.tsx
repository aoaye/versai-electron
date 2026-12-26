/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react'
import { operatorCommandBus } from '../../../src/renderer/src/commands/operatorCommandBus'
import { useOperatorBusBridge } from '../../../src/renderer/src/hooks/useOperatorBusBridge'
import type {
  ProductionCommandRequest,
  ProductionCommandResult
} from '../../../src/shared/productionControl'

function Harness(props: {
  presentPreview: jest.Mock
  setClear: jest.Mock
  setOutputMode: jest.Mock
  isClear?: boolean
}): null {
  useOperatorBusBridge({
    presentPreview: props.presentPreview,
    nextSlide: jest.fn(),
    prevSlide: jest.fn(),
    setBlackout: jest.fn(),
    setLogoOnly: jest.fn(),
    setClear: props.setClear,
    setOutputMode: props.setOutputMode,
    isBlackout: false,
    isLogoOnly: false,
    isClear: props.isClear ?? false,
    undo: jest.fn(),
    redo: jest.fn(),
    liveItemId: 'item-1',
    liveSlideId: 'slide-1',
    previewItemId: 'item-2',
    previewSlideId: 'slide-2',
    outputMode: 'live',
    agendaItemIds: ['item-1', 'item-2'],
    slideIdsByItem: { 'item-1': ['slide-1'], 'item-2': ['slide-2'] }
  })
  return null
}

describe('useOperatorBusBridge', () => {
  beforeEach(() => {
    operatorCommandBus.clear()
  })

  it('registers bus handlers, forwards main-to-renderer dispatches, and syncs state', async () => {
    let dispatchCb:
      ((payload: { requestId: string; request: ProductionCommandRequest }) => void) | null = null
    const sendResult = jest.fn<void, [string, ProductionCommandResult]>()
    const syncState = jest.fn().mockResolvedValue({ success: true })

    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        operatorBus: {
          syncState,
          onDispatch: (
            cb: (payload: { requestId: string; request: ProductionCommandRequest }) => void
          ) => {
            dispatchCb = cb
            return () => {
              dispatchCb = null
            }
          },
          sendResult
        }
      }
    })

    const presentPreview = jest.fn()
    const setClear = jest.fn()
    const setOutputMode = jest.fn()

    const { unmount } = render(
      <Harness presentPreview={presentPreview} setClear={setClear} setOutputMode={setOutputMode} />
    )

    expect(syncState).toHaveBeenCalledWith(
      expect.objectContaining({
        liveItemId: 'item-1',
        liveSlideId: 'slide-1',
        previewItemId: 'item-2',
        outputMode: 'live'
      })
    )
    expect(dispatchCb).not.toBeNull()

    dispatchCb!({
      requestId: 'req-1',
      request: {
        commandId: 'live.take',
        params: {},
        target: { kind: 'none', id: null },
        idempotencyKey: null,
        correlationId: 'corr-1',
        source: 'local_api',
        issuedAtMs: Date.now(),
        cancelTokenId: null
      }
    })

    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(presentPreview).toHaveBeenCalledTimes(1)
    expect(sendResult).toHaveBeenCalledWith(
      'req-1',
      expect.objectContaining({ ok: true, commandId: 'live.take' })
    )

    unmount()
    expect(operatorCommandBus.hasHandler('live.take')).toBe(false)
  })

  it('keeps live.clear one-shot even when isClear is true (VRS-467)', async () => {
    const setClear = jest.fn()
    const setOutputMode = jest.fn()
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        operatorBus: {
          syncState: jest.fn().mockResolvedValue({ success: true }),
          onDispatch: () => () => undefined,
          sendResult: jest.fn()
        }
      }
    })

    render(
      <Harness
        presentPreview={jest.fn()}
        setClear={setClear}
        setOutputMode={setOutputMode}
        isClear={true}
      />
    )

    await operatorCommandBus.dispatch({
      commandId: 'live.clear',
      params: {},
      target: { kind: 'none', id: null },
      idempotencyKey: null,
      correlationId: 'corr-clear',
      source: 'local_api',
      issuedAtMs: Date.now(),
      cancelTokenId: null
    })

    expect(setClear).toHaveBeenCalledTimes(1)
    expect(setOutputMode).not.toHaveBeenCalled()
  })
})
