// One operator-initiated job. Live work can interrupt even before the utility loads.
let job: { sessionId: string; controller: AbortController } | undefined

export function beginCleanup(sessionId: string): AbortController {
  if (job) throw Error('Transcript cleanup is already running.')
  const controller = new AbortController()
  job = { sessionId, controller }
  return controller
}
export function finishCleanup(controller: AbortController): void {
  if (job?.controller === controller) job = undefined
}
export function isCleanupRunning(): boolean {
  return Boolean(job)
}
export function interruptCleanup(sessionId?: string): void {
  if (job && (!sessionId || job.sessionId === sessionId)) job.controller.abort()
}
