import {
  test,
  expect,
  _electron as electron,
  type Page,
  type ElectronApplication
} from '@playwright/test'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdir, mkdtemp, rm, writeFile, realpath } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { chooseCaptions, chooseFixture } from '../e2e/helpers/captions'
import { closeRehearsal, waitForMainWindow } from '../e2e/helpers/launchElectron'
import {
  verifyMacToolArchitectures,
  artifacts,
  installedExecutable,
  isolatedEnv,
  tools,
  report,
  type Phase
} from './settings'

// Both launches use the default dashboard. The optional overlay helper can skip
// dismissal on slow runners, leaving the next workspace action behind a modal.
async function continueFromDashboard(page: Page): Promise<void> {
  const dashboard = page.getByRole('dialog', { name: 'Welcome to VersAI' })
  await expect(dashboard).toBeVisible({ timeout: 45000 })
  const proceed = dashboard.getByRole('button', { name: 'Continue without a plan', exact: true })
  await proceed.click()
  await expect(dashboard).toHaveCount(0)
  await expect(page.locator('.welcome-overlay')).toHaveCount(0)
}

test('packaged desktop without developer tools', async () => {
  const root = await mkdtemp(join(tmpdir(), 'versai-native-'))
  const profile = join(root, 'profile')
  const empty = join(root, 'empty')
  const artifact = artifacts.find(
    (item) => item === (process.env.VERSAI_TEST_ARTIFACT ?? 'directory')
  )
  if (!artifact) throw Error('Unknown package format')
  const binary = installedExecutable(artifact)
  const env = isolatedEnv(process.env, empty)
  const evidence = resolve('dist/qualification.json')
  let app: ElectronApplication | undefined
  const mark = async (next: Phase | null): Promise<void> => {
    console.log('Desktop qualification', next ?? 'complete')
    await writeFile(evidence, JSON.stringify(report(next, artifact), null, 2))
  }
  const launch = async (): Promise<ElectronApplication> => {
    const desktop = await electron.launch({
      executablePath: binary,
      args: ['--user-data-dir=' + profile],
      cwd: root,
      env,
      timeout: 30000,
      chromiumSandbox: process.env.CI === 'true'
    })
    app = desktop
    const info = await desktop.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      arch: process.arch,
      profile: app.getPath('userData'),
      resources: process.resourcesPath
    }))
    expect(info.packaged).toBe(true)
    expect(info.arch).toBe(process.arch)
    expect(await realpath(info.profile)).toBe(await realpath(profile))
    return desktop
  }
  const quit = async (desktop: ElectronApplication): Promise<void> => {
    const child = desktop.process()
    await Promise.all([
      desktop.waitForEvent('close', { timeout: 15000 }),
      desktop.evaluate(({ app }) => app.quit())
    ])
    await expect.poll(() => child.exitCode).toBe(0)
    app = undefined
  }
  try {
    await mkdir(empty)
    await mark('package')
    await realpath(binary)
    await mark('launch')
    const first = await launch()
    const page = await waitForMainWindow(first)
    await continueFromDashboard(page)
    await mark('media')
    const resources = await first.evaluate(() => process.resourcesPath)
    const [ffmpeg, ffprobe] = tools(resources, process.platform, process.arch)
    verifyMacToolArchitectures([ffmpeg, ffprobe], process.platform, process.arch)
    const wav = join(root, 'tone.wav')
    const opts = { env, cwd: root, timeout: 15000, windowsHide: true }
    execFileSync(
      ffmpeg,
      ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', wav],
      opts
    )
    expect(
      Number(
        execFileSync(
          ffprobe,
          ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav],
          opts
        ).toString()
      )
    ).toBeCloseTo(1)
    const duration = await page.evaluate(
      async (file) =>
        (await window.api.media.importFromPaths([file], 'audio', null)).data?.[0]?.duration,
      wav
    )
    expect(duration).toBeCloseTo(1)
    const fixture = join(root, 'fixture.srt')
    await chooseCaptions(first, fixture)
    const video = join(root, 'subtitles.mp4')
    execFileSync(
      ffmpeg,
      [
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=320x240:d=4',
        '-i',
        fixture,
        '-c:v',
        'mpeg4',
        '-c:s',
        'mov_text',
        video
      ],
      opts
    )
    await chooseFixture(first, video)
    const lines = await page.evaluate(async () =>
      (
        await window.api.recordingLyrics({ id: 'embedded-check', method: 'captions' })
      )?.cues.flatMap((c) => c.lines)
    )
    expect(lines).toContain('Across the hills')
    await mark('tools')
    await expect(page.evaluate(() => window.api.recordingTools!())).resolves.toMatchObject({
      youtube: false,
      ocr: false,
      ffmpeg: true,
      ocrStatus: 'missing'
    })
    await mark('workspace')
    const host = await first.browserWindow(page)
    await host.evaluate((win) => win.setContentSize(1280, 900))
    const menu = page.getByTestId('workspace-menu')
    const library = page.getByTestId('song-library-browser')
    try {
      await menu.click()
      await page.getByRole('menuitem', { name: /^Library/ }).click()
      await library.getByRole('button', { name: 'New Song', exact: true }).click()
    } catch (error) {
      console.error(
        'Workspace state',
        await page.evaluate(() => ({
          width: innerWidth,
          height: innerHeight,
          dialogs: document.querySelectorAll('[role=dialog]').length,
          buttons: document.querySelectorAll('button').length,
          alerts: document.querySelectorAll('[role=alert]').length
        }))
      )
      throw error
    }
    await page.getByRole('button', { name: 'Import lyrics', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Import lyrics' })
    await mark('fallback')
    await dialog.getByLabel('Song name').fill('Package fixture')
    await dialog.getByRole('button', { name: 'Recording', exact: true }).click()
    const url = dialog.getByLabel('Recording link (optional)')
    await url.fill('https://youtu.be/abcdefghijk')
    await expect(dialog.getByText(/YouTube needs yt-dlp.*local file/)).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Read link' })).toBeDisabled()
    await expect(dialog.getByText(/install Tesseract OCR/)).toBeVisible()
    await url.clear()
    await mark('captions')
    await chooseFixture(first, fixture)
    await dialog.getByRole('button', { name: 'Choose file' }).click()
    await expect(dialog.getByLabel('Slide preview', { exact: true })).toContainText(
      'Across the hills'
    )
    await dialog.getByRole('button', { name: 'Apply reviewed slides' }).click()
    await page.getByRole('button', { name: 'Save Song', exact: true }).click()
    await expect(
      page.getByTestId('song-library-browser').getByText('Package fixture', { exact: true }).first()
    ).toBeVisible()
    await mark('plan')
    const file = await page.evaluate(async (folder) => {
      const p = await window.api.project.create('Native smoke', folder)
      if (!p.success || !p.data) throw Error('Create failed')
      const saved = await window.api.project.save(
        p.data.metadata,
        [{ type: 'other', title: 'Saved item', id: 'item' }],
        { item: [{ text: 'Saved slide', id: 'slide' }] }
      )
      return saved.data?.path
    }, root)
    expect(file).toBeTruthy()
    await mark('quit')
    await quit(first)
    await mark('restart')
    const next = await launch()
    const reopened = await waitForMainWindow(next)
    await continueFromDashboard(reopened)
    await mark('persistence')
    const persisted = await reopened.evaluate(async (path) => {
      const songs = await window.api.songs.getAll()
      const plan = await window.api.project.open(path)
      const song = songs.data?.find((s) => s.title === 'Package fixture')
      return {
        song:
          song &&
          (await window.api.songs.getById(song.id)).data?.lyrics?.includes('Across the hills'),
        item: plan.data?.items[0]?.title,
        slide: plan.data?.slidesData.item?.[0]?.text
      }
    }, file!)
    expect(persisted).toEqual({ song: true, item: 'Saved item', slide: 'Saved slide' })
    await mark('exit')
    await quit(next)
    await mark('cleanup')
  } finally {
    if (app) await closeRehearsal(app).catch(() => {})

    await rm(root, { recursive: true, force: true, maxRetries: 5 }).catch((error) => {
      if (!app) throw error
      console.warn('Could not remove temporary test profile after failure.')
    })
  }
  await mark(null)
})
