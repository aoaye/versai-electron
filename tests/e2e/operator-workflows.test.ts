import { test, expect, type Locator } from '@playwright/test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  closeRehearsal,
  launchVersai,
  dismissLaunchOverlay,
  setMainWindowSize,
  waitForMainWindow
} from './helpers/launchElectron'
import { OperatorAudit } from './helpers/operatorAudit'

for (const width of [1440, 1024]) {
  test(`plan preparation, settings, monitoring and recovery at ${width}px`, async () => {
    test.setTimeout(120000)
    const dir = await mkdtemp(join(tmpdir(), 'versai-audit-'))
    const app = await launchVersai({ userDataDir: dir })
    try {
      const page = await waitForMainWindow(app)
      await setMainWindowSize(page, app, { width, height: width === 1024 ? 768 : 800 })
      const audit = new OperatorAudit(page, test.info())
      await expect(page.getByRole('heading', { name: 'Welcome to VersAI' })).toBeVisible()
      await expect
        .poll(() =>
          page.getByRole('dialog').evaluate((dialog) => {
            const { left, right, top, bottom } = dialog.getBoundingClientRect()
            return left >= -1 && right <= innerWidth + 1 && top >= -1 && bottom <= innerHeight + 1
          })
        )
        .toBe(true)
      await audit.capture('welcome')
      await dismissLaunchOverlay(page)
      const button = (name: string): Locator => page.getByRole('button', { name, exact: true })
      const activeDialog = page.getByRole('dialog')
      const live = page.getByTestId('live-monitor-box')
      await expect(live).toBeVisible()
      try {
        const emptyHint = page.getByText('Use + to add an item', { exact: true })
        const pane = page.getByTestId('service-flow')
        await expect(emptyHint).toBeVisible()
        const bounds = (await pane.boundingBox())!
        const hint = (await emptyHint.boundingBox())!
        expect(hint.y + hint.height).toBeLessThanOrEqual(bounds.y + bounds.height + 1)
        if (!(await page.getByTestId('song-library-browser').isVisible()))
          await page.locator('.versai-dockview-tab[data-panel-id="library-browser"]').click()
        for (const name of ['Songs', 'Scriptures']) {
          await expect(
            page.getByTestId('song-library-browser').getByRole('tab', { name }).getByText(name)
          ).toBeVisible()
        }
        const firstSong = page.getByTitle('Click to preview, Double click to add to Agenda').first()
        await expect(firstSong).toBeVisible()
        await expect
          .poll(
            () =>
              firstSong.evaluate((row) => {
                const title = row.querySelector('span')!.getBoundingClientRect()
                return row.contains(
                  document.elementFromPoint(title.x + title.width / 2, title.y + title.height / 2)
                )
              }),
            { message: 'A song title has a reachable first click in the default pane' }
          )
          .toBe(true)
        await expect(page.getByTestId('no-plan-banner')).toHaveCount(0)
        await audit.capture('default-workspace')
        const rail = page.getByTestId('song-library-browser')
        await rail.getByRole('tab', { name: 'Scriptures' }).click()
        await expect(page.getByLabel('Search songs', { exact: true })).toBeHidden()
        await rail.getByRole('tab', { name: 'Songs' }).click()
        await expect(page.getByLabel('Search songs', { exact: true })).toBeVisible()
        await audit.captureBounds('default-control-bounds', {
          planStart: page.getByRole('region', { name: 'Start a service plan' }),
          goLive: page
            .getByTestId('workspace-panel-output-preview')
            .getByRole('button', { name: 'Go Live', exact: true })
            .first()
        })
        await audit.assertContinuousText(live, async () => {
          await audit.task('Open a plan draft and cancel', async () => {
            const start = page.getByRole('region', { name: 'Start a service plan' })
            await audit.click('Create Plan', start.getByRole('button', { name: 'Create Plan' }))
            await expect(
              activeDialog.getByRole('heading', { name: 'Create a service plan' })
            ).toBeVisible()
            await audit.click('Cancel', activeDialog.getByRole('button', { name: 'Cancel' }))
            await expect(activeDialog).toHaveCount(0)
          })
          await audit.task('Prepare a song in the temporary agenda', async () => {
            await audit.click('First song', firstSong)
            await audit.click(
              'Add to Agenda',
              page
                .getByTestId('song-library-browser')
                .getByRole('button', { name: 'Add to Agenda' })
            )
            const warning = page.getByTestId('no-plan-banner')
            await expect(warning).toContainText('Agenda changes will be lost')
            const title = await firstSong.locator('span').first().innerText()
            const scratchPath = join(dir, 'Scratch plan.json')
            await app.evaluate(({ dialog }, path) => {
              dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
              dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
            }, scratchPath)
            await audit.click(
              'Save temporary plan',
              warning.getByRole('button', { name: 'Save Plan' })
            )
            await expect(warning).toHaveCount(0)
            const saved = JSON.parse(await readFile(scratchPath, 'utf8'))
            expect(saved.items).toEqual(
              expect.arrayContaining([expect.objectContaining({ title })])
            )
            await audit.click('File', button('File'))
            await audit.click(
              'Open saved temporary plan',
              page.getByRole('menuitem', { name: /Open Plan/ })
            )
            await expect(page.getByText('Opened plan: Scratch plan', { exact: true })).toBeVisible()
            if (!(await pane.isVisible()))
              await page.locator('.versai-dockview-tab[data-panel-id="service-flow"]').click()
            await expect(pane).toContainText(title)
          })
          await audit.task('Save and reopen a plan', async () => {
            const title = 'Operator rehearsal'
            await app.evaluate(({ dialog }, directory) => {
              dialog.showOpenDialog = async (...args: unknown[]) => {
                const options = args.at(-1) as { properties?: string[] }
                const selection = options.properties?.includes('openDirectory')
                  ? directory
                  : directory + '/Operator rehearsal.json'
                return { canceled: false, filePaths: [selection] }
              }
            }, dir)
            await audit.click('File', button('File'))
            await audit.click('New Plan', page.getByRole('menuitem', { name: /New Plan/ }))
            await activeDialog.getByLabel('Plan name').fill(title)
            await audit.click('Browse', activeDialog.getByRole('button', { name: 'Browse...' }))
            await audit.click(
              'Create Plan',
              activeDialog.getByRole('button', { name: 'Create Plan' })
            )
            await expect(activeDialog).toHaveCount(0)
            await audit.click('File', button('File'))
            await audit.click('Save Plan', page.getByRole('menuitem', { name: /Save Plan/ }))
            await audit.click('File', button('File'))
            await audit.click('Open Plan', page.getByRole('menuitem', { name: /Open Plan/ }))
            await expect(page.getByText('Opened plan: ' + title, { exact: true })).toBeVisible()
            await expect(page.getByText('Plan saved', { exact: true })).toHaveCount(0)
            await expect(page.getByText('Opened plan: Scratch plan', { exact: true })).toHaveCount(
              0
            )
          })
          await expect(page.getByRole('menu')).toHaveCount(0)
          await audit.capture('loaded-plan')
          const noticeSample = await page.evaluate(() => {
            const controls = Array.from(
              document.querySelectorAll<HTMLElement>(
                '[data-testid="workspace-panel-output-preview"] button, footer button'
              )
            )
            const covered = controls
              .filter((control) => {
                const r = control.getBoundingClientRect()
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                return !!hit?.closest('li[data-state="open"][data-swipe-direction]')
              })
              .map((control) => control.getAttribute('aria-label') || control.innerText)
            return {
              messages: Array.from(
                document.querySelectorAll<HTMLElement>(
                  'li[data-state="open"][data-swipe-direction]'
                )
              ).map((el) => el.innerText),
              covered
            }
          })
          await test.info().attach('notification-hit-test', {
            body: JSON.stringify(noticeSample),
            contentType: 'application/json'
          })
          expect(noticeSample.messages.length).toBeGreaterThan(0)
          expect(
            noticeSample.covered,
            'Preparation notifications leave output controls reachable'
          ).toEqual([])
          await audit.task('Start and end a rehearsal service', async () => {
            if (width < 1040) {
              await audit.click('More header actions', button('More header actions'))
              await audit.click(
                'Start Service',
                page.getByRole('menuitem', { name: 'Start Service' })
              )
            } else await audit.click('Start Service', page.getByTestId('start-service'))
            const recording = activeDialog.getByRole('switch', { name: 'Also record audio' })
            if ((await recording.getAttribute('aria-checked')) === 'true')
              await audit.click('Also record audio', recording)
            await audit.click('Start Service', activeDialog.getByTestId('service-start-confirm'))
            await expect(page.getByTestId('service-elapsed')).toBeVisible()
            if (width < 1040) {
              await audit.click('More header actions', button('More header actions'))
              await audit.click('End Service', page.getByRole('menuitem', { name: /^End Service/ }))
            } else await audit.click('End Service', page.getByTestId('end-service'))
            await expect(page.getByTestId('service-elapsed')).toHaveCount(0)
          })
          await audit.task('Inspect the audio settings', async () => {
            await audit.click('Settings', button('Settings'))
            await expect(activeDialog.getByRole('heading', { name: 'Settings' })).toBeVisible()
            expect(await activeDialog.evaluate((el) => el.contains(document.activeElement))).toBe(
              true
            )
            await page.keyboard.press('Tab')
            expect(await activeDialog.evaluate((el) => el.contains(document.activeElement))).toBe(
              true
            )
            const search = activeDialog.getByRole('searchbox', { name: 'Search settings' })
            await search.fill('microphone')
            await audit.click('Audio settings', activeDialog.getByTestId('settings-nav-audio'))
            const capture = activeDialog.getByRole('switch', { name: 'Enable audio capture' })
            await expect(capture).toBeVisible()
            expect((await capture.boundingBox())!.height).toBeGreaterThanOrEqual(24)
            await audit.capture('audio-settings')
            await page.keyboard.press('Escape')
            await expect(activeDialog).toHaveCount(0)
          })
          await audit.task('Find the full keyboard shortcut list', async () => {
            await audit.click('Keyboard shortcuts', button('Keyboard shortcuts'))
            await expect(
              activeDialog.getByRole('heading', { name: 'Shortcuts', exact: true })
            ).toBeVisible()
            await page.keyboard.press('Escape')
            await expect(activeDialog).toHaveCount(0)
          })
          await audit.task('Hide diagnostics by default', async () => {
            await audit.click('Workspace', page.getByTestId('workspace-menu'))
            await expect(page.getByRole('menuitem', { name: /^Diagnostics/ })).toHaveCount(0)
            await page.keyboard.press('Escape')
          })
          await audit.task('Search a service archive without presenting it', async () => {
            const toolsName = width < 1040 ? 'More header actions' : 'Service tools'
            await audit.click(toolsName, button(toolsName))
            await audit.click(
              'Open Service Review',
              page.getByRole('menuitem', { name: 'Open Service Review', exact: true })
            )
            const archive = page.getByTestId('workspace-panel-service-review')
            const query = archive.getByRole('textbox', { name: 'Search past services' })
            const run = archive
              .getByTestId('archive-service-row')
              .filter({ hasText: 'Operator rehearsal' })
            await expect(run).toBeVisible()
            await query.fill('zzmissingrehearsal')
            await expect(run).toHaveCount(0)
            await expect(archive.getByTestId('archive-service-list-empty')).toBeVisible()
            await audit.click(
              'Clear archive search',
              archive.getByRole('button', { name: 'Clear search', exact: true })
            )
            await expect(query).toHaveValue('')
            await expect(run).toBeVisible()
            await audit.click('Rehearsal archive entry', run)
            const switcher = archive.getByRole('radiogroup', { name: 'Review pane' })
            const tab = (name: string): Locator =>
              switcher.getByRole('radio', { name, exact: true })
            await expect(tab('Transcript')).toHaveAttribute('aria-checked', 'true')
            await expect(archive.getByTestId('service-title-heading')).toContainText(
              'Operator rehearsal'
            )
            const text = archive.getByTestId('transcript-empty-state')
            const player = archive.getByTestId('service-audio-player-empty')
            const inspector = archive.getByTestId('service-inspector-pane')
            await expect(text).toBeInViewport({ ratio: 0.99 })
            await expect(player).toBeInViewport({ ratio: 0.99 })
            await expect(inspector).toBeHidden()
            await expect
              .poll(async () => {
                const [t, p] = await Promise.all([text.boundingBox(), player.boundingBox()])
                return Boolean(t && p && t.y + t.height <= p.y + 1)
              })
              .toBe(true)
            await expect(
              archive.getByRole('button', { name: 'More actions', exact: true })
            ).toBeInViewport({ ratio: 0.99 })
            const exportButton = archive.getByTestId('service-export-menu-trigger')
            await audit.click('Export', exportButton)
            await expect(archive.getByTestId('service-export-menu')).toBeInViewport({ ratio: 0.99 })
            await audit.click('Close export', exportButton)
            await audit.capture('review-transcript')
            await audit.click('Inspector', tab('Inspector'))
            await expect(inspector).toBeInViewport({ ratio: 0.99 })
            await expect(text).toBeHidden()
            await audit.capture('review-inspector')
            await audit.click('Past services', tab('Past services'))
            await expect(run).toHaveAttribute('aria-selected', 'true')
            await expect(run).toBeInViewport()
          })
          await audit.task('Find scripture help and restore the lookup', async () => {
            await audit.click('Help', button('Help'))
            await audit.click(
              'Operator help',
              page.getByRole('menuitem', { name: 'Operator help' })
            )
            const question = activeDialog.getByRole('textbox')
            await expect(question).toBeFocused()
            await question.fill('Bible verse')
            await audit.click(
              'Search',
              activeDialog.getByRole('button', { name: 'Search', exact: true })
            )
            await audit.click(
              'Open Scriptures',
              activeDialog.getByRole('button', { name: 'Open Scriptures' })
            )
            await expect(page.getByTestId('library-tab-scriptures')).toHaveAttribute(
              'aria-selected',
              'true'
            )
          })
        })
        await audit.task('Present a prepared deck', async () => {
          const success = await page.evaluate(async () => {
            const now = new Date()
            const result = await window.api.slides.create({
              id: 'audit-deck',
              title: 'Rehearsal deck',
              category: 'General',
              content: JSON.stringify([{ id: 'first', text: 'Ready to begin' }]),
              createdAt: now,
              updatedAt: now
            })
            return result.success
          })
          expect(success).toBe(true)
          await audit.click('Workspace', page.getByTestId('workspace-menu'))
          await audit.click('Media Browser', page.getByRole('menuitem', { name: /^Media Browser/ }))
          await audit.click('Slides', button('Slides'))
          const deck = page.getByText('Rehearsal deck', { exact: true })
          await audit.click('Rehearsal deck', deck)
          await expect(page.getByTestId('preview-monitor-box')).toContainText('Ready to begin')
          await audit.click('Go Live', button('Go Live').first())
          await expect(live).toContainText('Ready to begin')
          const prompt = page.getByRole('dialog', { name: 'Start service?' })
          await audit.click(
            'Start tracking the rehearsal',
            prompt.getByTestId('service-start-confirm')
          )
        })
        await audit.task('Freeze and release the output', async () => {
          await audit.click('Freeze', button('Freeze'))
          await expect(button('Frozen')).toHaveAttribute('aria-pressed', 'true')
          await audit.click('Frozen', button('Frozen'))
          await expect(button('Freeze')).toHaveAttribute('aria-pressed', 'false')
          const stateToasts = page
            .locator('li[data-state="open"]')
            .filter({ hasText: /Output (?:Un)?[Ff]rozen/ })
          await expect(stateToasts).toHaveCount(1)
          await expect(stateToasts).toContainText('Output Unfrozen')
        })
        for (const theme of ['Dark', 'Light']) {
          await audit.click(theme + ' theme', page.getByRole('radio', { name: theme, exact: true }))
          await audit.sampleIdleControl(theme + '-freeze', button('Freeze'))
          await audit.checkTextContrast(theme + '-freeze', button('Freeze'))
          await audit.click('Freeze', button('Freeze'))
          await audit.sampleIdleControl(theme + '-frozen', button('Frozen'))
          await audit.checkTextContrast(theme + '-frozen', button('Frozen'))
          await audit.click('Frozen', button('Frozen'))
          for (const mode of ['Clear', 'Logo', 'Blackout']) {
            const toggle = button(mode)
            await audit.click(mode, toggle)
            await expect(toggle).toHaveAttribute('aria-pressed', 'true')
            await audit.sampleIdleControl(theme + '-' + mode, toggle)
            await audit.checkTextContrast(theme + '-' + mode, toggle)
            await audit.click(mode, toggle)
            await expect(toggle).toHaveAttribute('aria-pressed', 'false')
          }
          await audit.capture('workspace-' + theme)
        }
      } catch (error) {
        await audit.capture('workflow-failure')
        throw error
      } finally {
        await audit.report()
      }
    } finally {
      try {
        await closeRehearsal(app)
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    }
  })
}
