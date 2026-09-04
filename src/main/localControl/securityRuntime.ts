import { app } from 'electron'
import path from 'node:path'
import { ClientCredentialStore } from './clientCredentialStore'
import { PairingService } from './pairingService'
import { LocalControlAuditLog } from './auditLog'

export class LocalControlSecurityRuntime {
  readonly credentials: ClientCredentialStore
  readonly pairing: PairingService
  readonly audit: LocalControlAuditLog
  private nowMs: () => number = () => Date.now()

  constructor(rootDir: string | null) {
    this.credentials = new ClientCredentialStore(rootDir, () => this.nowMs())
    this.pairing = new PairingService(this.credentials, () => this.nowMs())
    this.audit = new LocalControlAuditLog(rootDir, () => this.nowMs())
  }

  setNowMs(nowMs: () => number): void {
    this.nowMs = nowMs
    this.credentials.setNowMs(nowMs)
    this.pairing.setNowMs(nowMs)
    this.audit.setNowMs(nowMs)
  }

  currentTimeMs(): number {
    return this.nowMs()
  }

  async resetForTests(rootDir: string | null = null): Promise<void> {
    const next = new LocalControlSecurityRuntime(rootDir)
    next.setNowMs(this.nowMs)
    singleton = next
    await singleton.credentials.clearForTests()
    await singleton.audit.clearForTests()
  }
}

let singleton: LocalControlSecurityRuntime | null = null

export function getLocalControlSecurityRuntime(): LocalControlSecurityRuntime {
  if (!singleton) {
    let root: string | null = null
    try {
      if (app?.isReady?.() || (app as { isReady?: () => boolean })?.isReady?.()) {
        root = path.join(app.getPath('userData'), 'local-control')
      }
    } catch {
      root = null
    }
    singleton = new LocalControlSecurityRuntime(root)
  }
  return singleton
}

export function initLocalControlSecurityRuntime(rootDir: string): LocalControlSecurityRuntime {
  singleton = new LocalControlSecurityRuntime(rootDir)
  return singleton
}

export async function resetLocalControlSecurityRuntimeForTests(
  rootDir: string | null = null
): Promise<LocalControlSecurityRuntime> {
  singleton = new LocalControlSecurityRuntime(rootDir)
  await singleton.credentials.clearForTests()
  await singleton.audit.clearForTests()
  singleton.pairing.cancelPairing()
  return singleton
}
