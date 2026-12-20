import { expectEditorLayout } from './helpers/editorLayout'
import { writeFile } from 'node:fs/promises'
import { test, expect, type Locator } from '@playwright/test'
import {
  launchVersai,
  waitForMainWindow,
  dismissLaunchOverlay,
  setMainWindowSize,
  closeRehearsal
} from './helpers/launchElectron'

async function fits(control: Locator): Promise<void> {
  await expect(control).toBeVisible()
  await expect
    .poll(() =>
      control.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        return (
          el.scrollWidth <= el.clientWidth + 1 &&
          [rect.left + 3, rect.right - 3].every((x) =>
            el.contains(document.elementFromPoint(x, rect.y + rect.height / 2))
          )
        )
      })
    )
    .toBe(true)
}

test('document tabs preserve the draft and output controls in a compact workspace', async () => {
  test.setTimeout(90000)
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    await dismissLaunchOverlay(page)
    const button = (name: string): Locator =>
      page.getByRole('button', { name, exact: true }).first()
    await button('Settings').click()
    await page.getByTestId('settings-nav-appearance').click()
    for (const name of ['Spacious', 'Large', 'Show'])
      await page
        .getByTestId('settings-hub-content')
        .getByRole('radio', { name, exact: true })
        .click()
    await page.keyboard.press('Escape')
    const live = page.getByTestId('live-monitor-box')
    const original = await live.innerText()
    if (!(await page.getByTestId('song-library-browser').isVisible()))
      await page.locator('.versai-dockview-tab[data-panel-id="library-browser"]').click()
    await button('New Song').click()
    await fits(button('Save Song'))
    await fits(button('Import lyrics'))
    const draft = page.getByLabel('Bulk lyrics paste field')
    await draft.fill('Keep this unsaved verse')
    const song = page.locator('.song-workspace')
    await page.screenshot({ path: test.info().outputPath('song.png') })
    await expectEditorLayout(song)
    await song.getByRole('button', { name: 'Preview slides' }).click()
    await expect(song.locator('.song-preview-pane')).toBeVisible()
    await song.getByRole('button', { name: 'Edit lyrics' }).click()
    await expect(draft).toHaveValue('Keep this unsaved verse')
    await page
      .getByTestId('song-library-browser')
      .getByText('Amazing Grace', { exact: true })
      .first()
      .click()
    await expect(page.getByTestId('workspace-panel-editor-viewer')).toContainText('Amazing Grace')
    const tab = page.locator('.versai-dockview-tab[data-panel-id^="doc-"]').first()
    await tab.click()
    await expect(draft).toHaveValue('Keep this unsaved verse')
    await button('Help').click()
    await page.getByRole('menuitem', { name: 'Operator help' }).click()
    const help = page.getByRole('dialog', { name: 'Operator help' })
    await help.getByLabel('What are you trying to do?').fill('create a slide deck')
    await help.getByRole('button', { name: 'Search', exact: true }).click()
    await help.getByRole('button', { name: 'Show Media Browser' }).click()
    await button('Slides').click()
    await button('New Deck').click()
    await page.getByPlaceholder('Deck title').fill('Rehearsal slides')
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    const deck = page
      .locator('[data-document-session]')
      .filter({ has: page.getByLabel('Deck title', { exact: true }) })
    await fits(deck.getByRole('button', { name: 'Close', exact: true }))
    await fits(button('Go Live'))
    const stage = page.getByTestId('design-canvas-stage')
    await expect.poll(() => stage.evaluate((el) => el.clientWidth)).toBeGreaterThan(180)
    await expect(stage).toBeInViewport({ ratio: 0.98 })
    await expect
      .poll(() =>
        stage.evaluate((el) => {
          const span = el.querySelector('[data-rich-block] span')!
          const rect = span.getBoundingClientRect()
          const box = el.getBoundingClientRect()
          return (
            rect.top >= box.top &&
            rect.bottom <= box.bottom &&
            rect.left >= box.left &&
            rect.right <= box.right &&
            parseFloat(getComputedStyle(span).fontSize) > 2
          )
        })
      )
      .toBe(true)
    const view = (name: string): Locator => deck.getByRole('radio', { name, exact: true })
    await view('Properties').click()
    await expect(deck.getByText('Loop Presentation')).toBeVisible()
    await view('Slides').click()
    await deck.getByRole('button', { name: 'Add Slide' }).click()
    await expect(stage).toBeVisible()
    await expectEditorLayout(deck)
    await fits(deck.getByRole('button', { name: 'Save', exact: true }))
    const card = page
      .getByTitle('Right-click for options. Double-click to add to agenda.')
      .filter({ hasText: 'Rehearsal slides' })
    await card.click({ button: 'right' })
    const menu = page.getByRole('menu', { name: 'Media actions' })
    await expect(menu).toBeInViewport({ ratio: 0.99 })
    await page.screenshot({ path: test.info().outputPath('deck-actions.png') })
    await fits(menu.getByRole('menuitem', { name: 'Delete Slide Deck' }))
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(button('Clear')).toHaveAttribute('aria-pressed', 'false')
    await setMainWindowSize(page, app, { width: 1920, height: 1080 })
    await expect(stage).toBeVisible()
    await fits(button('Go Live'))
    await tab.click()
    await expect(draft).toHaveValue('Keep this unsaved verse')
    await expect(live).toHaveText(original)
  } finally {
    await closeRehearsal(app)
  }
})

test('first Bible install fits three-digit references in the compact lookup', async () => {
  const app = await launchVersai()
  try {
    const page = await waitForMainWindow(app)
    await setMainWindowSize(page, app, { width: 1024, height: 768 })
    await dismissLaunchOverlay(page)
    const fixture = test.info().outputPath('TST.xml')
    const chapters = Array.from({ length: 119 }, (_, c) => {
      const verses = Array.from(
        { length: c === 118 ? 176 : 1 },
        (_, v) => `<VERS vnumber="${v + 1}">Example passage ${c + 1}.${v + 1}</VERS>`
      ).join('')
      return `<CHAPTER cnumber="${c + 1}">${verses}</CHAPTER>`
    }).join('')
    await writeFile(
      fixture,
      `<?xml version="1.0" encoding="UTF-8"?><XMLBIBLE biblename="Fixture Bible"><INFORMATION><identifier>TST</identifier></INFORMATION><BIBLEBOOK bnumber="19" bname="Psalms">${chapters}</BIBLEBOOK></XMLBIBLE>`
    )
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
    }, fixture)
    if (!(await page.getByTestId('song-library-browser').isVisible()))
      await page.locator('.versai-dockview-tab[data-panel-id="library-browser"]').click()
    await page.getByTestId('song-library-browser').getByRole('tab', { name: 'Scriptures' }).click()
    await page.getByRole('button', { name: 'Install Translation', exact: true }).first().click()
    await page.getByLabel('Composed scripture reference').fill('Psalms 119:176')
    const rails = page.getByTestId('scripture-lookup-rails')
    await expect(rails).toHaveAttribute('data-chip-columns', '1')
    for (const title of ['Chapter 119', 'Verse 176']) {
      const number = rails.getByTitle(title, { exact: true })
      await number.scrollIntoViewIfNeeded()
      await fits(number)
    }
    await expect(page.getByTestId('workspace-panel-editor-viewer')).toContainText(
      'Example passage 119.176'
    )
  } finally {
    await closeRehearsal(app)
  }
})
