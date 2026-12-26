import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

// Run against the Linux directory payload with a display (or xvfb-run). Launch
// outside the project so missing packaged dependencies cannot resolve from cwd.
const binary = resolve(process.argv[2] ?? 'dist/linux-unpacked/versai-electron')
const profile = await mkdtemp(join(tmpdir(), 'versai-release-inference-'))
const output = []
const args = ['--remote-debugging-port=0', '--user-data-dir=' + profile]
if (process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) args.push('--ozone-platform=x11')
const desktop = spawn(binary, args, { cwd: profile, stdio: ['ignore', 'ignore', 'pipe'] })
desktop.stderr.on('data', (data) => {
  output.push(data.toString())
  if (output.length > 100) output.shift()
})
let launchError
desktop.on('error', (error) => {
  launchError = error
})
const exited = once(desktop, 'close').catch(() => {})
let browser
try {
  let port
  for (let attempt = 0; attempt < 150 && !port; attempt++) {
    if (launchError) throw launchError
    if (desktop.exitCode !== null || desktop.signalCode)
      throw new Error('Desktop exited during startup')
    const endpoint = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')
    port = Number(endpoint.split('\n')[0])
    if (!port) await delay(200)
  }
  assert.ok(port, 'The packaged desktop did not expose its debugging port')
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + port)
  const context = browser.contexts()[0]
  let operator
  for (let attempt = 0; attempt < 100 && !operator; attempt++) {
    operator = context.pages().find((page) => page.url().endsWith('/index.html'))
    if (!operator) await delay(200)
  }
  assert.ok(operator, 'Operator window missing')
  await operator.waitForFunction(() => window.api?.retrieval && window.api?.help)
  let activeModel
  for (let attempt = 0; attempt < 120 && !activeModel; attempt++) {
    activeModel = await operator.evaluate(async () => {
      const status = await window.api.retrieval.getModelStatus()
      return status.data?.activeModelId
    })
    if (!activeModel) await delay(500)
  }
  assert.equal(activeModel, 'balanced-arctic-embed-s', 'The bundled model did not activate')
  const outcome = await operator.evaluate(async () => {
    const result = await window.api.retrieval.search('the lord watches over his flock', {
      searchTranslationIds: ['WEB'],
      displayTranslationId: 'WEB',
      surface: 'manual'
    })
    return result.data?.partial.semanticOutcome
  })
  assert.equal(outcome, 'included', 'The bundled semantic query failed')

  const wav = await readFile(new URL('./transcribe-spike/fixtures/speech/jfk.wav', import.meta.url))
  const data = wav.indexOf('data', 12)
  assert.ok(data >= 0, 'PCM fixture missing its data chunk')
  const pcm = wav.subarray(data + 8, data + 8 + wav.readUInt32LE(data + 4))
  const text = await operator.evaluate(async (audio) => {
    const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))
    const samples = Float32Array.from(new Int16Array(bytes.buffer), (v) => v / 32768)
    return window.api.help.dictate('package-smoke', samples)
  }, pcm.toString('base64'))
  assert.match(text, /country/i, 'Local dictation failed on the JFK fixture')
  console.log('Packaged semantic search and local dictation passed.')
} catch (error) {
  console.error(output.join('').slice(-8000))
  throw error
} finally {
  await browser?.close()
  desktop.kill()
  if (desktop.pid && desktop.exitCode === null && desktop.signalCode === null) {
    await Promise.race([exited, delay(2500)])
    if (desktop.pid && desktop.exitCode === null && desktop.signalCode === null) {
      desktop.kill('SIGKILL')
      await exited
    }
  }
  await rm(profile, { recursive: true, force: true })
}
