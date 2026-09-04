const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const { VersaiLocalControlClient } = require('../src/client.js')

describe('VersaiLocalControlClient loop prevention', () => {
  test('sets command-from-feedback guard while applying authoritative state', () => {
    const client = new VersaiLocalControlClient({ token: 'v1.test' })
    let guardSeen = false
    client.onFeedback(() => {
      guardSeen = client._commandFromFeedback === true
    })
    client.applyAuthoritativeState({ 'feedback.output_mode': 'clear' })
    assert.equal(client.variables.output_mode, 'clear')
    assert.equal(guardSeen, true)
    assert.equal(client._commandFromFeedback, false)
  })

  test('refuses commands while feedback guard is active', async () => {
    const client = new VersaiLocalControlClient({ token: 'v1.test' })
    client._commandFromFeedback = true
    await assert.rejects(() => client.sendCommand('live.take'), /feedback handler/i)
  })

  test('refuses missing targets without fallback', async () => {
    const client = new VersaiLocalControlClient({ token: 'v1.test' })
    const result = await client.sendCommand('agenda.select_item', { targetId: null })
    assert.equal(result.ok, false)
    assert.equal(result.code, 'unavailable_target')
  })
})
