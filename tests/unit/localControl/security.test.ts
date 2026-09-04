import { ClientCredentialStore } from '../../../src/main/localControl/clientCredentialStore'
import { PairingService } from '../../../src/main/localControl/pairingService'
import { LocalControlAuditLog } from '../../../src/main/localControl/auditLog'
import { LOCAL_CONTROL_FULL_CONTROL_SCOPES } from '../../../src/shared/localControl'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

describe('localControl credential and audit stores', () => {
  it('stores hashed tokens and never writes plaintext secrets', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'lc-cred-'))
    const store = new ClientCredentialStore(root)
    const { token, record } = await store.createClient({
      displayName: 'Desk',
      scopes: LOCAL_CONTROL_FULL_CONTROL_SCOPES
    })
    expect(token.startsWith('v1.')).toBe(true)
    const disk = await readFile(path.join(root, 'clients.json'), 'utf8')
    expect(disk).not.toContain(token)
    expect(disk).toContain(record.tokenHash)
    const verified = await store.verifyToken(token)
    expect(verified.ok).toBe(true)
    await store.revokeClient(record.clientId)
    const revoked = await store.verifyToken(token)
    expect(revoked).toEqual({ ok: false, reason: 'revoked' })
  })

  it('audits without storing presented content or tokens', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'lc-audit-'))
    const audit = new LocalControlAuditLog(root)
    await audit.append({
      clientId: 'lc_1',
      kind: 'command',
      commandId: 'live.take',
      correlationId: 'c1',
      resultCode: 'ok',
      targetKind: 'slide',
      targetIdPresent: true,
      serviceTimeUs: 123
    })
    const rows = await audit.list(10)
    expect(rows[0]).toMatchObject({
      commandId: 'live.take',
      targetIdPresent: true,
      serviceTimeUs: 123
    })
    const raw = await readFile(path.join(root, 'audit.jsonl'), 'utf8')
    expect(raw).not.toMatch(/slide text|John 3:16|v1\./i)
  })

  it('issues single-use pairing codes via PairingService', async () => {
    const store = new ClientCredentialStore(null)
    const pairing = new PairingService(store)
    const started = pairing.startPairing({ scopes: ['observe'] })
    const first = await pairing.redeem({ code: started.code, clientName: 'A' })
    expect(first.ok).toBe(true)
    const second = await pairing.redeem({ code: started.code })
    expect(second).toEqual({ ok: false, reason: 'invalid' })
  })
})
