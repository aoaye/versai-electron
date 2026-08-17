import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'

export function electronExecutable(): string {
  const bin = process.platform === 'win32' ? 'electron.cmd' : 'electron'
  return join(__dirname, '../../../node_modules/.bin', bin)
}

export function createE2eUserDataDir(prefix = 'versai-e2e-'): string {
  return mkdtempSync(join(tmpdir(), prefix))
}

export async function launchVersai(options?: {
  userDataDir?: string
}): Promise<ElectronApplication> {
  const userDataDir = options?.userDataDir ?? createE2eUserDataDir()
  return electron.launch({
    args: [`--user-data-dir=${userDataDir}`, join(__dirname, '../../../out/main/index.js')],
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

export async function dismissLaunchOverlay(page: Page): Promise<void> {
  const welcome = page.getByRole('heading', { name: 'Welcome to VersAI' })
  try {
    await welcome.waitFor({ state: 'visible', timeout: 8000 })
  } catch {
    return
  }
  await page.getByLabel('Close').click()
  await welcome.waitFor({ state: 'hidden' })
}
