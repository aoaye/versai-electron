import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { join } from 'path'

export function electronExecutable(): string {
  const bin = process.platform === 'win32' ? 'electron.cmd' : 'electron'
  return join(__dirname, '../../../node_modules/.bin', bin)
}

export async function launchVersai(options?: {
  userDataDir?: string
}): Promise<ElectronApplication> {
  const args = [join(__dirname, '../../../out/main/index.js')]
  if (options?.userDataDir) {
    args.unshift(`--user-data-dir=${options.userDataDir}`)
  }
  return electron.launch({
    args,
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
