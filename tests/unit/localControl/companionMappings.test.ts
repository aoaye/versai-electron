import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  buildCompanionManifestV1,
  companionReferenceActions,
  migrateCompanionMapping,
  migrateCompanionMappings
} from '../../../src/shared/localControl'
import { buildProductionControlRegistry } from '../../../src/shared/productionControl'

describe('Companion mapping manifest (VRS-233)', () => {
  const manifest = buildCompanionManifestV1()
  const registry = buildProductionControlRegistry()

  it('covers AC reference commands and output-status feedback', () => {
    const ids = new Set(companionReferenceActions(manifest).map((a) => a.commandId))
    for (const required of [
      'live.take',
      'live.next',
      'live.previous',
      'live.clear',
      'live.blackout',
      'live.logo',
      'agenda.select_item',
      'agenda.select_section',
      'timer.start',
      'timer.stop'
    ]) {
      expect(ids.has(required)).toBe(true)
    }
    expect(manifest.feedbacks.some((f) => f.eventId === 'feedback.output_mode')).toBe(true)
    expect(manifest.streamDeckNativePlugin).toBe(false)
  })

  it('keeps every action/feedback id inside the production-control registry', () => {
    const commandIds = new Set(registry.commands.map((c) => c.id))
    const eventIds = new Set(registry.events.map((e) => e.id))
    for (const action of manifest.actions) {
      expect(commandIds.has(action.commandId)).toBe(true)
      expect(action.id).toBe(action.commandId)
    }
    for (const feedback of manifest.feedbacks) {
      expect(eventIds.has(feedback.eventId)).toBe(true)
      expect(feedback.id).toBe(feedback.eventId)
    }
  })

  it('matches the exported integrations/companion/manifest.v1.json', () => {
    const disk = JSON.parse(
      readFileSync(path.join(__dirname, '../../../integrations/companion/manifest.v1.json'), 'utf8')
    ) as ReturnType<typeof buildCompanionManifestV1>
    expect(disk.version).toBe(manifest.version)
    expect(disk.actions.map((a) => a.id)).toEqual(manifest.actions.map((a) => a.id))
    expect(disk.feedbacks.map((f) => f.id)).toEqual(manifest.feedbacks.map((f) => f.id))
    expect(disk.streamDeckNativePlugin).toBe(false)
  })

  it('migrates saved mappings and reports removed commands without fallback', () => {
    const ok = migrateCompanionMapping({
      manifestVersion: 0,
      actionId: 'live.take',
      label: 'Take'
    })
    expect(ok.status).toBe('migrated')
    expect(ok.mapping?.actionId).toBe('live.take')

    const removed = migrateCompanionMapping({
      manifestVersion: 1,
      actionId: 'live.does_not_exist'
    })
    expect(removed.status).toBe('removed')
    expect(removed.mapping).toBeNull()

    const missingTarget = migrateCompanionMapping({
      manifestVersion: 1,
      actionId: 'agenda.select_item'
    })
    expect(missingTarget.status).toBe('unavailable_target')

    const batch = migrateCompanionMappings([
      { manifestVersion: 1, actionId: 'live.take' },
      { manifestVersion: 1, actionId: 'ghost.command' }
    ])
    expect(batch.kept).toHaveLength(1)
    expect(batch.removed[0]?.actionId).toBe('ghost.command')
  })

  it('reference profile only references known presets', () => {
    const profile = JSON.parse(
      readFileSync(
        path.join(__dirname, '../../../integrations/companion/profiles/versai-reference-v1.json'),
        'utf8'
      )
    ) as {
      streamDeckNativePlugin: boolean
      pages: Array<{ buttons: Array<{ presetId: string }> }>
    }
    expect(profile.streamDeckNativePlugin).toBe(false)
    const presetIds = new Set(manifest.presets.map((p) => p.id))
    for (const page of profile.pages) {
      for (const button of page.buttons) {
        expect(presetIds.has(button.presetId)).toBe(true)
      }
    }
  })
})
