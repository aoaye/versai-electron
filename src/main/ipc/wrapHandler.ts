import type { IpcMainInvokeEvent } from 'electron'
import type { ZodType } from 'zod'
import type { IpcResponse } from '../../shared/types'

function isIpcResponse(value: unknown): value is IpcResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    typeof (value as IpcResponse).success === 'boolean'
  )
}

export function wrapHandler<TArgs extends unknown[], TData>(
  fn: (
    ...args: TArgs
  ) => Promise<TData | IpcResponse<TData> | void> | TData | IpcResponse<TData> | void,
  argsSchema?: ZodType<TArgs>
): (_event: IpcMainInvokeEvent, ...rawArgs: unknown[]) => Promise<IpcResponse<TData>> {
  return async (_event, ...rawArgs) => {
    try {
      let args = rawArgs as TArgs
      if (argsSchema) {
        const parsed = argsSchema.safeParse(rawArgs)
        if (!parsed.success) {
          const message =
            parsed.error.issues.map((issue) => issue.message).join('; ') || 'Invalid input'
          return { success: false, error: { message } }
        }
        args = parsed.data
      }

      const result = await fn(...args)
      if (isIpcResponse(result)) {
        return result as IpcResponse<TData>
      }
      if (result === undefined) {
        return { success: true } as IpcResponse<TData>
      }
      return { success: true, data: result as TData }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error)
      return { success: false, error: { message } }
    }
  }
}
