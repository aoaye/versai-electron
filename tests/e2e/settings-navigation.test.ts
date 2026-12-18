import { test, expect } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  waitForMainWindow
} from './helpers/launchElectron'

test('settings separates setup tasks and finds advanced controls without changing preferences', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'versai-settings-'))
  const app = await launchVersai({ userDataDir: dir })
  try {
    const page = await waitForMainWindow(app)
    await page.setViewportSize({ width: 1024, height: 768 })
    await dismissLaunchOverlay(page)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const content = page.getByTestId('settings-hub-content')
    const search = page.getByTestId('settings-hub-search')
    const nav = (id: string) => page.getByTestId('settings-nav-' + id)
    const row = (id: string) => content.locator(`[data-settings-row="${id}"]`)
    for (const group of ['Preferences', 'Content', 'Production', 'System']) {
      await expect(
        page.getByTestId('settings-hub-sidebar').getByText(group, { exact: true })
      ).toHaveCount(1)
    }
    await expect(row('startup')).toBeVisible()
    await expect(row('presentation-mode')).toHaveCount(0)
    await expect(row('local-ai-assistant')).toHaveCount(0)
    for (const [section, setting] of [
      ['workspace', 'advanced-mode'],
      ['songs', 'song-library'],
      ['scripture', 'bible-translations'],
      ['media', 'quick-media'],
      ['branding', 'church-logo'],
      ['presentation', 'presentation-mode'],
      ['storage', 'transcript-retention-mode'],
      ['audio', 'live-audio-capture']
    ]) {
      await nav(section).click()
      await expect(nav(section)).toHaveAttribute('aria-current', 'page')
      await expect(row(setting)).toBeVisible()
      await expect(content.getByRole('heading', { level: 3 })).toHaveCount(1)
    }
    await expect(row('live-transcription-backend')).toHaveCount(0)
    await expect(row('live-audio-vad')).toHaveCount(0)
    await content.getByRole('button', { name: 'Routing and voice detection' }).click()
    await expect(row('live-audio-vad')).toBeVisible()

    for (const [query, section, setting] of [
      ['lyric following', 'ai', 'lyric-tracking-diagnostics'],
      ['semantic search', 'ai', 'live-retrieval-quality'],
      ['SMPTE', 'localControl', 'time-code-ltc-enabled'],
      ['recording retention', 'storage', 'service-recording-retention-days']
    ]) {
      await search.fill(query)
      await expect(nav(section)).toHaveAttribute('aria-current', 'page')
      await expect(row(setting)).toBeVisible()
    }
    await search.fill('transcription')
    await nav('audio').click()
    await expect(search).toHaveValue('transcription')
    await expect(row('live-audio-capture')).toBeVisible()
    await search.fill('no-such-setting-here')
    await content.getByRole('button', { name: 'Clear search' }).click()
    await nav('workspace').click()
    await expect(content.getByTestId('settings-advanced-mode-toggle')).not.toBeChecked()
    await page.keyboard.press('Escape')
    await expect(content).toHaveCount(0)
  } finally {
    await closeRehearsal(app)
    await rm(dir, { recursive: true, force: true })
  }
})
