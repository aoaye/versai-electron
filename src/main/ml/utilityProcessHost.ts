import { acceptInferenceObservation } from './inferenceDiagnostics'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { unwrapUtilityMessage } from './utilityEntryPort'

export { unwrapUtilityMessage }

export interface UtilityChild<THostToUtility = unknown> {
  postMessage: (message: THostToUtility, transfer?: unknown[]) => void
  on: (event: 'message' | 'exit' | 'error', listener: (arg: unknown) => void) => void
  kill: () => void
}

export type ForkFn<THostToUtility = unknown> = (modulePath: string) => UtilityChild<THostToUtility>

export function resolveUtilityModulePath(fromDir: string, fileName: string): string {
  // Electron resolves unpacked native files through the archive as well. Starting
  // at the physical sibling hides JavaScript dependencies stored in app.asar.
  return join(fromDir, fileName)
}

export function getElectronUtilityFork<THostToUtility = unknown>(
  modulePath?: string
): ForkFn<THostToUtility> | undefined {
  let forkFn: ((targetPath: string) => UtilityChild<THostToUtility>) | undefined
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as {
      utilityProcess?: { fork: (targetPath: string) => UtilityChild<THostToUtility> }
    }
    if (typeof electron?.utilityProcess?.fork === 'function') {
      forkFn = (targetPath: string) => {
        const child = electron.utilityProcess!.fork(targetPath)
        return {
          postMessage: (message, transfer) => child.postMessage(message, transfer),
          kill: () => child.kill(),
          on(event, listener) {
            if (event === 'message')
              child.on(event, (value) => {
                if (!acceptInferenceObservation(unwrapUtilityMessage(value))) listener(value)
              })
            else child.on(event, listener)
          }
        }
      }
    }
  } catch {
    // Jest / Node CLI fallback
  }

  if (!forkFn) {
    return undefined
  }

  if (modulePath && !existsSync(modulePath)) {
    throw new Error(`Utility process entry missing: ${modulePath}`)
  }

  return forkFn
}
