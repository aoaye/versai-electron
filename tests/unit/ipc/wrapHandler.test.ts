import { z } from 'zod'
import { wrapHandler } from '../../../src/main/ipc/wrapHandler'
import { idSchema } from '../../../src/main/ipc/schemas'

describe('wrapHandler', () => {
  it('returns success with data on successful handler', async () => {
    const handler = wrapHandler(async (value: string) => `hello-${value}`)
    const result = await handler({} as Electron.IpcMainInvokeEvent, 'world')
    expect(result).toEqual({ success: true, data: 'hello-world' })
  })

  it('returns success without data when handler returns void', async () => {
    const handler = wrapHandler(async () => {
      /* no return */
    })
    const result = await handler({} as Electron.IpcMainInvokeEvent)
    expect(result).toEqual({ success: true })
  })

  it('passes through IpcResponse returned by handler', async () => {
    const handler = wrapHandler(async () => ({
      success: false as const,
      error: { message: 'Canceled' }
    }))
    const result = await handler({} as Electron.IpcMainInvokeEvent)
    expect(result).toEqual({ success: false, error: { message: 'Canceled' } })
  })

  it('returns normalized error when handler throws Error', async () => {
    const handler = wrapHandler(async () => {
      throw new Error('boom')
    })
    const result = await handler({} as Electron.IpcMainInvokeEvent)
    expect(result).toEqual({ success: false, error: { message: 'boom' } })
  })

  it('returns normalized error when handler throws non-Error', async () => {
    const handler = wrapHandler(async () => {
      throw 'plain string failure'
    })
    const result = await handler({} as Electron.IpcMainInvokeEvent)
    expect(result).toEqual({ success: false, error: { message: 'plain string failure' } })
  })

  it('rejects invalid args when schema is provided', async () => {
    const handler = wrapHandler(async (id: string) => id, z.tuple([idSchema]))
    const result = await handler({} as Electron.IpcMainInvokeEvent, '')
    expect(result.success).toBe(false)
    expect(result.error?.message).toContain('ID is required')
  })
})
