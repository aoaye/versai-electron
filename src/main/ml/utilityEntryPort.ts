export interface UtilityParentPort<THostToUtility = unknown, TUtilityToHost = unknown> {
  postMessage: (message: TUtilityToHost) => void
  on: (
    event: 'message',
    listener: (event: { data?: THostToUtility } | THostToUtility) => void
  ) => void
}

export function getUtilityParentPort<THostToUtility = unknown, TUtilityToHost = unknown>(
  workerParentPort?: unknown
): UtilityParentPort<THostToUtility, TUtilityToHost> | null {
  const proc = process as NodeJS.Process & {
    parentPort?: UtilityParentPort<THostToUtility, TUtilityToHost>
  }
  return (
    proc.parentPort ??
    (workerParentPort as UtilityParentPort<THostToUtility, TUtilityToHost> | null) ??
    null
  )
}

export function unwrapUtilityMessage<T>(event: unknown): T {
  if (event && typeof event === 'object' && 'data' in event) {
    return (event as { data: T }).data
  }
  return event as T
}
