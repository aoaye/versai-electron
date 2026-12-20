import { test, expect, type Locator } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  closeRehearsal,
  dismissLaunchOverlay,
  launchVersai,
  setMainWindowSize,
  waitForMainWindow
} from './helpers/launchElectron'

test('settings separates setup tasks and finds advanced controls without changing preferences', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'versai-settings-'))
  const app = await launchVersai({ userDataDir: dir })
  try {
    const page = await waitForMainWindow(app)
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    await dismissLaunchOverlay(page)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const content = page.getByTestId('settings-hub-content')
    const search = page.getByTestId('settings-hub-search')
    const nav = (id: string): Locator => page.getByTestId('settings-nav-' + id)
    const row = (id: string): Locator => content.locator(`[data-settings-row="${id}"]`)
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
      if (section === 'media') {
        await row('library-review').getByRole('button', { name: 'Check library' }).click()
        await expect(row('library-review').getByRole('status')).toContainText('media entries')
      }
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
    await page.getByRole('button', { name: 'Open operator help' }).click()
    const help = page.getByRole('dialog', { name: 'Operator help' })
    await help.getByLabel('What are you trying to do?').fill('midnight')
    await help.getByRole('button', { name: 'Search', exact: true }).click()
    await help.getByRole('button', { name: 'Open Appearance' }).click()
    await expect(nav('appearance')).toHaveAttribute('aria-current', 'page')
    await expect(row('operator-theme')).toBeVisible()
    for (const name of ['Large', 'Spacious'])
      await content.getByRole('radio', { name, exact: true }).click()
    for (const id of [
      'general',
      'appearance',
      'workspace',
      'shortcuts',
      'songs',
      'scripture',
      'media',
      'branding',
      'presentation',
      'outputs',
      'audio',
      'ai',
      'localControl',
      'account',
      'storage',
      'backup',
      'diagnostics',
      'about'
    ]) {
      await nav(id).click()
      await expect(content.getByRole('heading', { level: 3 })).toHaveCount(1)
      await expect(content.locator('[data-settings-row]').first()).toBeVisible()
      await expect
        .poll(() => content.evaluate((el) => el.scrollWidth - el.clientWidth), {
          message: 'Settings overflow on ' + id
        })
        .toBeLessThanOrEqual(1)
      await expect
        .poll(
          () =>
            content
              .locator('button, label, [data-settings-row] p')
              .evaluateAll((elements) =>
                elements
                  .filter(
                    (el) =>
                      el.clientWidth &&
                      el.textContent?.trim() &&
                      !el.hasAttribute('title') &&
                      (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
                  )
                  .map((el) => el.textContent?.trim().slice(0, 60))
              ),
          { message: 'Clipped settings labels on ' + id }
        )
        .toEqual([])
      await page.screenshot({ path: test.info().outputPath(id + '.png') })
    }
  } finally {
    await closeRehearsal(app)
    await rm(dir, { recursive: true, force: true })
  }
})
