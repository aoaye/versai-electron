import { ipcMain } from 'electron'
import type {
  ProductionCommandResult,
  ProductionStateSnapshot
} from '../../../shared/productionControl'
import {
  resolveRendererCommandResult,
  updateSyncedProductionState
} from '../../localControl/rendererCommandBridge'
import { wrapHandler } from '../wrapHandler'

export function registerOperatorBusHandlers(): void {
  ipcMain.handle(
    'operatorBus:syncState',
    wrapHandler(async (patch: Partial<ProductionStateSnapshot>) => {
      if (patch && typeof patch === 'object') {
        updateSyncedProductionState(patch)
      }
    })
  )

  ipcMain.on('operatorBus:result', (_event, payload: { requestId?: unknown; result?: unknown }) => {
    if (!payload || typeof payload.requestId !== 'string') return
    const res = payload.result
    if (!res || typeof res !== 'object' || typeof (res as { ok?: unknown }).ok !== 'boolean') {
      return
    }
    resolveRendererCommandResult(payload.requestId, res as ProductionCommandResult)
  })
}
