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

async function checkSegmentedFields(content: Locator): Promise<void> {
  const fields = content.locator('[data-settings-segmented]')
  const problems = await fields.evaluateAll((rows) =>
    rows.flatMap((row) => {
      const [label, track] = Array.from(row.children)
      if (!row.clientWidth) return []
      const box = row.getBoundingClientRect()
      const l = label.getBoundingClientRect()
      const t = track.getBoundingClientRect()
      const beside = l.bottom > t.top && t.bottom > l.top
      const style = getComputedStyle(track)
      const buttons = Array.from(track.children)
      const tight =
        buttons.reduce((w, b) => w + b.getBoundingClientRect().width, 0) +
        parseFloat(style.columnGap) * (buttons.length - 1) +
        parseFloat(style.paddingLeft) +
        parseFloat(style.paddingRight) +
        parseFloat(style.borderLeftWidth) +
        parseFloat(style.borderRightWidth)
      const fits = l.width + t.width + parseFloat(getComputedStyle(row).columnGap) < box.width - 1
      return Math.abs(t.right - box.right) > 1 ||
        t.left < box.left - 1 ||
        t.width > tight + 2 ||
        (fits && !beside) ||
        (beside && l.right > t.left + 1)
        ? [label.textContent]
        : []
    })
  )
  expect(problems).toEqual([])
}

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
    await expect(row('startup').locator('[data-settings-segmented]')).toBeVisible()
    await checkSegmentedFields(content)
    const choices = row('startup').getByRole('radio')
    await choices.first().focus()
    await page.keyboard.press('ArrowRight')
    await expect(choices.nth(1)).toBeFocused()
    await expect(row('presentation-mode')).toHaveCount(0)
    await expect(row('local-ai-assistant')).toHaveCount(0)
    for (const [section, setting] of [
      ['workspace', 'advanced-mode'],
      ['songs', 'song-library'],
      ['scripture', 'bible-translations'],
      ['media', 'quick-media'],
      ['branding', 'church-logo'],
      ['presentation', 'presentation-mode'],
      ['storage', 'service-recording-retention-days'],
      ['audio', 'transcript-retention-mode'],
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
      ['lyric following', 'ai', 'live-lyric-tracking'],
      ['auto-live', 'ai', 'scripture-automation'],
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
      await expect(content.getByRole('heading', { level: 3 })).toHaveCount(id === 'ai' ? 2 : 1)
      if (id === 'ai')
        await expect(
          content
            .getByTestId('settings-ai-models-hub')
            .getByRole('heading', { name: 'AI Models & Downloads' })
        ).toBeVisible()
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
      await checkSegmentedFields(content)
      await page.screenshot({ path: test.info().outputPath(id + '.png') })
    }
  } finally {
    await closeRehearsal(app)
    await rm(dir, { recursive: true, force: true })
  }
})

test('live assistance settings survive restart and tracking can pause a live song', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'versai-assistance-'))
  let app = await launchVersai({ userDataDir: dir })
  try {
    const page = await waitForMainWindow(app)
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    await dismissLaunchOverlay(page)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByTestId('settings-nav-ai').click()
    const voice = page.getByTestId('voice-navigation-cues-toggle')
    await expect(voice).toHaveAttribute('data-state', 'checked')
    await voice.click()
    const term = page.getByTestId('live-custom-hotwords-input')
    await term.fill('Pastor Chris')
    await term.press('Comma')
    await term.fill('Assembly = a sembly, ass embly')
    await term.press('Enter')
    await expect(page.getByRole('button', { name: 'Remove Pastor Chris' })).toBeVisible()
    await term.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('hotwords.png') })
    const tracking = page.getByTestId('live-lyric-tracking-toggle')
    const bind = (): Promise<string | null | undefined> =>
      page.evaluate(
        async () =>
          (
            await window.api.lyricTracking.bindLiveSong({
              itemId: 'example',
              songId: 'example',
              serviceRunId: 'test',
              lyrics: '[Verse]\nFirst line\nSecond line'
            })
          ).data?.itemId
      )
    expect(await bind()).toBe('example')
    await tracking.click()
    const item = (): Promise<string | null | undefined> =>
      page.evaluate(async () => (await window.api.lyricTracking.getSnapshot()).data?.itemId)
    await expect.poll(item).toBeNull()
    expect(await bind()).toBeNull()
    await tracking.click()
    await expect.poll(item).toBe('example')
    await tracking.click()
    await expect.poll(item).toBeNull()
    await voice.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('tracking.png') })
    await page.evaluate(() => window.api.lyricTracking.unbindLiveSong('unbind'))
    await closeRehearsal(app)
    app = await launchVersai({ userDataDir: dir })
    const next = await waitForMainWindow(app)
    await dismissLaunchOverlay(next)
    expect(await next.evaluate(async () => (await window.api.settings.get()).data)).toMatchObject({
      voiceNavigationCuesEnabled: false,
      lyricTrackingEnabled: false,
      customHotwords: 'Pastor Chris\nAssembly = a sembly, ass embly',
      automationLevel: 'suggestions_only'
    })
  } finally {
    await closeRehearsal(app)
    await rm(dir, { recursive: true, force: true })
  }
})
