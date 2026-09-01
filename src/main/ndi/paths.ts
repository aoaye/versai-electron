import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'

/**
 * Resolve packaged or dev-time NDI sender binary + library directory.
 * Packaged: `<resources>/ndi/versai_ndi_sender`
 * Dev: `resources/ndi/linux-x64/versai_ndi_sender` after `make package-runtime`
 */
export function resolveNdiRuntimeDir(): string | null {
  const candidates: string[] = []
  try {
    if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
      candidates.push(join(process.resourcesPath, 'ndi'))
    }
  } catch {
    // ignore
  }

  try {
    if (app && typeof app.isPackaged === 'boolean' && app.isPackaged === false) {
      if (typeof app.getAppPath === 'function') {
        candidates.push(join(app.getAppPath(), 'resources', 'ndi', 'linux-x64'))
      }
    }
  } catch {
    // Unit tests mock a partial electron.app
  }

  candidates.push(join(process.cwd(), 'resources', 'ndi', 'linux-x64'))

  for (const dir of candidates) {
    if (existsSync(join(dir, 'versai_ndi_sender'))) return dir
  }
  return null
}

export function resolveNdiSenderBinary(): string | null {
  const dir = resolveNdiRuntimeDir()
  if (!dir) return null
  const bin = join(dir, 'versai_ndi_sender')
  return existsSync(bin) ? bin : null
}
