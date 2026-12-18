import { mkdtempSync, rmSync } from 'fs'
import { join } from 'path'
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'

export function electronExecutable(): string {
  const bin = process.platform === 'win32' ? 'electron.cmd' : 'electron'
  return join(__dirname, '../../../node_modules/.bin', bin)
}

// A test may restart Electron with the same profile. Retire only directories
// created here, once the worker has finished all relaunches. Playwright scopes afterEach
// to the first file importing this shared module, so it misses later files.
const profiles = new Set<string>()
process.once('exit', () => {
  for (const dir of profiles) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
    profiles.delete(dir)
  }
})

export function createE2eUserDataDir(prefix = 'versai-e2e-'): string {
  const dir = mkdtempSync(test.info().outputPath(prefix))
  profiles.add(dir)
  return dir
}

export async function launchVersai(options?: {
  userDataDir?: string
  microphoneFixture?: string
}): Promise<ElectronApplication> {
  const userDataDir = options?.userDataDir ?? createE2eUserDataDir()
  return electron.launch({
    args: [
      `--user-data-dir=${userDataDir}`,
      ...(options?.microphoneFixture
        ? [
            '--use-fake-device-for-media-stream',
            `--use-file-for-fake-audio-capture=${options.microphoneFixture}`
          ]
        : []),
      join(__dirname, '../../../out/main/index.js')
    ],
    executablePath: electronExecutable()
  })
}

export async function waitForMainWindow(app: ElectronApplication): Promise<Page> {
  let mainWindow: Page | undefined
  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    mainWindow = app.windows().find((w) => w.url().includes('index.html'))
    if (mainWindow) return mainWindow
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('Main window (index.html) did not appear')
}

/** Tear down a disposable profile after checking its user-visible result. */
export async function closeRehearsal(app: ElectronApplication): Promise<void> {
  try {
    await app.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy()
    })
  } finally {
    await app.close()
  }
}

export async function dismissLaunchOverlay(page: Page): Promise<void> {
  const welcome = page.getByRole('heading', { name: 'Welcome to VersAI' })
  try {
    await welcome.waitFor({ state: 'visible', timeout: 8000 })
  } catch {
    return
  }
  // Prefer the dialog dismiss control; title-bar also exposes aria-label="Close".
  const dialogClose = page
    .getByRole('heading', { name: 'Welcome to VersAI' })
    .locator('..')
    .getByRole('button', { name: 'Close' })
  if (await dialogClose.count()) {
    await dialogClose.click()
  } else {
    await page.getByRole('button', { name: 'Close' }).last().click()
  }
  await welcome.waitFor({ state: 'hidden' })
}

/** Resize the native host so Electron and its renderer agree on the available space. */
export async function setMainWindowSize(
  page: Page,
  app: ElectronApplication,
  size: { width: number; height: number }
): Promise<{ width: number; height: number }> {
  const win = await app.browserWindow(page)
  await win.evaluate((host, next) => host.setContentSize(next.width, next.height), size)
  // The frameless operator window has no native title bar or border.
  // Read both sizes in one frame, including after the splash window closes.
  await expect
    .poll(() => page.evaluate(() => [outerWidth, outerHeight, innerWidth, innerHeight]))
    .toEqual([size.width, size.height, size.width, size.height])
  return page.evaluate(() => ({ width: outerWidth, height: outerHeight }))
}
