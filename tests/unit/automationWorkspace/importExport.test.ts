import {
  assertImportAcceptance,
  buildAutomationExportBundle,
  previewAutomationImport,
  stripAutomationSecrets
} from '../../../src/shared/automationWorkspace'
import { emptyMidiControlProfile } from '../../../src/shared/midiControl'
import { emptyLightingControlProfile } from '../../../src/shared/lightingControl'
import { emptyTimecodeCuesProfile } from '../../../src/shared/timecodeCues'

describe('automation workspace import/export (VRS-237)', () => {
  it('strips secret keys from nested objects', () => {
    const { value, strippedPaths } = stripAutomationSecrets({
      midi: { enabled: true, token: 'secret-token', nested: { apiKey: 'x' } },
      keep: 1
    })
    expect(strippedPaths).toEqual(expect.arrayContaining(['midi.token', 'midi.nested.apiKey']))
    expect(value).toEqual({ midi: { enabled: true, nested: {} }, keep: 1 })
  })

  it('export bundle never includes tokens', () => {
    const midi = {
      ...emptyMidiControlProfile(),
      token: 'should-not-export'
    } as ReturnType<typeof emptyMidiControlProfile> & { token: string }
    const bundle = buildAutomationExportBundle({ midi, nowMs: 1 })
    expect(JSON.stringify(bundle)).not.toMatch(/should-not-export/)
    expect(bundle.version).toBe(1)
  })

  it('preview strips secrets and apply is blocked without review acceptance', () => {
    const raw = {
      version: 1,
      token: 'leak',
      midi: emptyMidiControlProfile(),
      lighting: emptyLightingControlProfile(),
      timecodeCues: emptyTimecodeCuesProfile()
    }
    const preview = previewAutomationImport(raw)
    expect(preview.ok).toBe(true)
    expect(preview.strippedSecretPaths).toContain('token')
    expect(preview.sanitizedBundle).not.toBeNull()
    expect(JSON.stringify(preview.sanitizedBundle)).not.toMatch(/leak/)

    const blocked = assertImportAcceptance(preview, [])
    expect(blocked.ok).toBe(false)
    expect(blocked.errors[0]).toMatch(/Review required|token mismatch/)

    const accepted = assertImportAcceptance(
      preview,
      preview.diffs.filter((d) => d.requiresAcceptance).map((d) => d.id),
      preview.previewToken
    )
    expect(accepted.ok).toBe(true)
    expect(accepted.appliedDiffIds.length).toBeGreaterThan(0)

    const swapped = assertImportAcceptance(
      previewAutomationImport({
        version: 1,
        midi: { ...emptyMidiControlProfile(), enabled: true }
      }),
      preview.diffs.filter((d) => d.requiresAcceptance).map((d) => d.id),
      preview.previewToken
    )
    expect(swapped.ok).toBe(false)
    expect(swapped.errors[0]).toMatch(/token mismatch|stale/i)
  })
})
