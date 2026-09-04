const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {
  MANIFEST,
  streamDeckNativePluginClaimed,
  buildActionList,
  buildPresetList,
  createModuleClass
} = require('../src/main.js')

describe('companion module package', () => {
  test('loads manifest and does not claim a native Stream Deck plugin', () => {
    assert.equal(MANIFEST.moduleId, 'versai-local-control')
    assert.equal(streamDeckNativePluginClaimed(), false)
    assert.ok(buildActionList().length >= 10)
    assert.ok(buildPresetList().length >= 5)
  })

  test('has Companion runtime manifest for installability', () => {
    const manifestPath = path.join(__dirname, '..', 'companion', 'manifest.json')
    assert.ok(fs.existsSync(manifestPath))
    const runtime = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    assert.equal(runtime.id, 'versai-local-control')
    assert.equal(runtime.runtime.entrypoint, '../src/main.js')
    assert.match(String(runtime.description), /not a native Elgato plugin/i)
  })

  test('reference profile exists and status preset has no take action', () => {
    const profilePath = path.join(__dirname, '..', 'profiles', 'versai-reference-v1.json')
    assert.ok(fs.existsSync(profilePath))
    const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'))
    assert.equal(profile.streamDeckNativePlugin, false)
    const status = MANIFEST.presets.find((p) => p.id === 'preset.status_output')
    assert.ok(status)
    assert.equal(status.actionId, undefined)
    assert.equal(status.feedbackId, 'feedback.output_mode')
  })

  test('createModuleClass is exported for Companion hosts', () => {
    assert.equal(typeof createModuleClass, 'function')
  })
})
