/**
 * Extensive Playwright UI Tour for VersAI
 *
 * Launches the built Electron app, walks through all 6 phases of the UI
 * (Onboarding, Editors/Scripture, Media Browser tabs, Service Flow & Live
 * Output, Service Review & Archive, and all 11 Settings Hub sections),
 * captures screenshots + console/page errors, and writes `manifest.json`
 * to `artifacts/ui-tour/` for agentic UI/UX auditing.
 *
 * Usage:
 *   npm run build
 *   node scripts/ui-tour.mjs
 */

/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { mkdirSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'
import { _electron as electron } from '@playwright/test'

const ROOT = resolve(import.meta.dirname, '..')
const OUT_DIR = join(ROOT, 'artifacts', 'ui-tour')
mkdirSync(OUT_DIR, { recursive: true })

function electronExecutable() {
  const bin = process.platform === 'win32' ? 'electron.cmd' : 'electron'
  return join(ROOT, 'node_modules', '.bin', bin)
}

async function waitForMainWindow(app) {
  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().includes('index.html'))
    if (win) return win
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('Main window (index.html) did not appear within 20s')
}

async function captureStage(page, manifest, id, label, action) {
  const entry = { id, label, screenshot: `${id}.png`, status: 'ok', notes: [] }
  try {
    if (action) await action()
    await page.waitForTimeout(350)
    await page.screenshot({ path: join(OUT_DIR, entry.screenshot), fullPage: false })
  } catch (err) {
    entry.status = 'skipped'
    entry.notes.push(err instanceof Error ? err.message : String(err))
  }
  manifest.stages.push(entry)
}

async function tryClick(locator, description) {
  const count = await locator.count()
  if (count === 0) {
    throw new Error(`Element not found: ${description}`)
  }
  await locator.first().click({ timeout: 5000 })
}

async function main() {
  const userDataDir = process.env.VERSAI_TOUR_USER_DATA_DIR || join(ROOT, '.ui-tour-profile')
  mkdirSync(userDataDir, { recursive: true })
  console.log(`Using persistent tour profile: ${userDataDir}`)
  const manifest = {
    generatedAt: new Date().toISOString(),
    outputDir: OUT_DIR,
    consoleErrors: [],
    pageErrors: [],
    stages: []
  }

  const app = await electron.launch({
    args: [`--user-data-dir=${userDataDir}`, join(ROOT, 'out', 'main', 'index.js')],
    executablePath: electronExecutable()
  })

  try {
    const page = await waitForMainWindow(app)
    await page.setViewportSize({ width: 1440, height: 900 })

    page.on('console', (msg) => {
      if (msg.type() === 'error') manifest.consoleErrors.push(msg.text())
    })
    page.on('pageerror', (err) => {
      manifest.pageErrors.push(err.message)
    })

    // -------------------------------------------------------------------------
    // Phase 1: Onboarding & Empty State
    // -------------------------------------------------------------------------
    await captureStage(
      page,
      manifest,
      '01-launch-overlay',
      'Initial Launch / Welcome Overlay',
      async () => {
        await page.waitForLoadState('domcontentloaded')
        await page.waitForTimeout(1000)
      }
    )

    // 2. Open New Project Dialog (only if no recent plan is available to open)
    const recentPlanBtn = page
      .locator(
        '[data-testid="recent-project-item"], button:has-text("demo-plan"), button:has-text("UI Tour")'
      )
      .first()
    const hasRecentPlan =
      (await recentPlanBtn.count()) > 0 && (await recentPlanBtn.isVisible().catch(() => false))

    if (hasRecentPlan) {
      await captureStage(
        page,
        manifest,
        '02-open-recent-plan',
        'Open Seeded Recent Plan',
        async () => {
          await recentPlanBtn.click()
          await page.waitForTimeout(800)
        }
      )
      await captureStage(
        page,
        manifest,
        '03-main-workspace',
        'Main Workspace (with active plan)',
        async () => {}
      )
    } else {
      // Dismiss launch overlay if visible
      const welcome = page.getByRole('heading', { name: 'Welcome to VersAI' })
      if (await welcome.isVisible().catch(() => false)) {
        await page.keyboard.press('Escape')
        await welcome.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {})
      }

      await captureStage(
        page,
        manifest,
        '02-new-project-dialog',
        'New Project Dialog',
        async () => {
          await tryClick(
            page.getByRole('button', { name: /create plan|new plan/i }),
            'Create Plan / New Plan button'
          )
        }
      )

      // 3. Create a temporary plan so active-plan toolbar controls are unlocked
      await captureStage(
        page,
        manifest,
        '03-main-workspace',
        'Main Workspace (with active plan)',
        async () => {
          const nameInput = page.getByRole('textbox').first()
          if (await nameInput.isVisible().catch(() => false)) {
            await nameInput.fill('UI Tour Demo')
            const createBtn = page.getByRole('button', { name: /^create( plan)?$/i })
            if (await createBtn.count()) {
              await createBtn.first().click()
              await page.waitForTimeout(800)
            } else {
              await page.keyboard.press('Escape')
            }
          }
        }
      )
    }

    // -------------------------------------------------------------------------
    // Phase 2: Library & Center Editors
    // -------------------------------------------------------------------------
    await captureStage(
      page,
      manifest,
      '04-library-songs',
      'Library Browser — Songs Tab',
      async () => {
        await tryClick(page.getByRole('button', { name: /^songs$/i }), 'Songs tab')
      }
    )

    await captureStage(
      page,
      manifest,
      '05-new-song-editor',
      'New Song / Slide Editor',
      async () => {
        const styleTab = page.getByRole('button', { name: /^style$/i })
        if (await styleTab.count()) await styleTab.first().click()
        await tryClick(
          page
            .locator('button[title*="New Song" i], button[aria-label*="New Song" i]')
            .or(page.getByRole('button', { name: /new song/i })),
          'New Song button'
        )
      }
    )

    await captureStage(
      page,
      manifest,
      '06-library-scriptures',
      'Library Browser — Scriptures Tab & Viewer',
      async () => {
        await tryClick(page.getByRole('button', { name: /^scriptures$/i }), 'Scriptures tab')
        // Select Genesis -> Chapter 1 if available so ScriptureViewer & Style Settings are active
        const genesis = page.getByRole('button', { name: /^genesis$/i }).first()
        if (await genesis.isVisible().catch(() => false)) {
          await genesis.click({ force: true })
          const ch1 = page.getByRole('button', { name: /^1$/ }).first()
          if (await ch1.isVisible().catch(() => false)) await ch1.click({ force: true })
        }
      }
    )

    await captureStage(
      page,
      manifest,
      '07-scripture-style-dialog',
      'Scripture Style Dialog',
      async () => {
        const styleTab = page.getByRole('button', { name: /^style$/i })
        if (await styleTab.count()) await styleTab.first().click()
        await tryClick(
          page
            .locator('button[title*="Style" i], button[aria-label*="Style" i]')
            .or(page.getByRole('button', { name: /style settings/i })),
          'Style Settings button'
        )
      }
    )

    await captureStage(
      page,
      manifest,
      '07b-display-template-editor',
      'Display Template Editor',
      async () => {
        await tryClick(
          page.getByRole('button', {
            name: /open display template editor|template(s)? editor|edit template/i
          }),
          'Open Display Template Editor button'
        )
      }
    )
    await page.keyboard.press('Escape').catch(() => {})
    await page.keyboard.press('Escape').catch(() => {})

    // -------------------------------------------------------------------------
    // Phase 3: Media Browser (all 7 tabs)
    // -------------------------------------------------------------------------
    const mediaTabs = [
      ['08-media-recent', 'Recent'],
      ['09-media-background', 'Background Media'],
      ['10-media-videos', 'Videos'],
      ['11-media-images', 'Images'],
      ['12-media-audio', 'Audio'],
      ['13-media-themes', 'Themes'],
      ['14-media-slides', 'Slides']
    ]
    for (const [id, tabName] of mediaTabs) {
      await captureStage(page, manifest, id, `Media Browser — ${tabName}`, async () => {
        await tryClick(
          page.getByRole('button', { name: new RegExp(`^${tabName}$`, 'i') }),
          `Media tab: ${tabName}`
        )
      })
    }

    // -------------------------------------------------------------------------
    // Phase 4: Service Flow, Header Popovers & Live Output
    // -------------------------------------------------------------------------
    await captureStage(
      page,
      manifest,
      '15-countdown-timer',
      'Worship Service Countdown Timer Popover',
      async () => {
        const viewTab = page.getByRole('button', { name: /^view$/i })
        if (await viewTab.count()) await viewTab.first().click()
        await tryClick(
          page.locator(
            'button[title*="Timer" i], button[aria-label*="Timer" i], button[title*="Countdown" i], button[aria-label*="Countdown" i]'
          ),
          'Countdown Timer'
        )
      }
    )
    await page.keyboard.press('Escape').catch(() => {})

    await captureStage(
      page,
      manifest,
      '16-global-search',
      'Global Search Input & Dropdown',
      async () => {
        const search = page.getByRole('textbox', { name: /search/i }).first()
        await tryClick(search, 'Global Search input')
        await search.fill('love')
      }
    )
    await page.keyboard.press('Escape').catch(() => {})

    await captureStage(page, manifest, '17-live-transcript', 'Live Transcript Panel', async () => {
      await tryClick(
        page.getByRole('button', { name: /live transcript/i }),
        'Live Transcript toggle'
      )
    })

    await captureStage(
      page,
      manifest,
      '18-go-live-output',
      'Go Live & Output Footer Controls',
      async () => {
        await tryClick(page.getByRole('button', { name: /go live/i }), 'Go Live button')
      }
    )

    // -------------------------------------------------------------------------
    // Phase 5: Service Review, Archive & Preflight
    // -------------------------------------------------------------------------
    await captureStage(
      page,
      manifest,
      '19-service-review',
      'Service Review Workspace',
      async () => {
        const reviewBtn = page.getByRole('button', { name: /service review/i })
        if (await reviewBtn.count()) {
          await reviewBtn.first().click()
        } else {
          // Start & End Service to open Service Review
          const startBtn = page.getByRole('button', { name: /start service/i })
          if (await startBtn.count()) {
            await startBtn.first().click()
            await page.waitForTimeout(300)
            await tryClick(page.getByRole('button', { name: /end service/i }), 'End Service')
          } else {
            throw new Error('Element not found: Open Service Review / Start Service')
          }
        }
      }
    )

    await captureStage(page, manifest, '20-archive', 'Archive Workspace', async () => {
      await tryClick(page.getByRole('button', { name: /archive/i }), 'Open Archive')
    })

    await captureStage(
      page,
      manifest,
      '21-production-preflight',
      'Production Preflight Dialog',
      async () => {
        await tryClick(page.getByRole('button', { name: /preflight/i }), 'Production Preflight')
      }
    )
    await page.keyboard.press('Escape').catch(() => {})

    // -------------------------------------------------------------------------
    // Phase 6: Settings Hub (all 11 sections)
    // -------------------------------------------------------------------------
    await captureStage(page, manifest, '22-settings-open', 'Settings Hub', async () => {
      await tryClick(page.getByRole('button', { name: /settings/i }), 'Settings button')
    })

    const settingsSections = [
      ['23-settings-general', 'General'],
      ['24-settings-account', 'Account'],
      ['25-settings-appearance', 'Appearance'],
      ['26-settings-outputs', 'Outputs'],
      ['27-settings-media', 'Media'],
      ['28-settings-audio', 'Audio'],
      ['29-settings-local-control', 'Local Control'],
      ['30-settings-shortcuts', 'Shortcuts'],
      ['31-settings-backup', 'Backup'],
      ['32-settings-diagnostics', 'Diagnostics'],
      ['33-settings-about', 'About']
    ]
    const sidebar = page.getByTestId('settings-hub-sidebar')
    for (const [id, sectionName] of settingsSections) {
      await captureStage(page, manifest, id, `Settings — ${sectionName}`, async () => {
        await tryClick(
          sidebar.getByRole('button', { name: new RegExp(sectionName, 'i') }),
          `Settings section: ${sectionName}`
        )
      })
    }
  } finally {
    await app.close()
  }

  writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2))
  const okCount = manifest.stages.filter((s) => s.status === 'ok').length
  console.log(
    `UI tour complete: ${okCount}/${manifest.stages.length} stages captured in ${OUT_DIR}`
  )
}

main().catch((err) => {
  console.error('UI tour failed:', err)
  process.exit(1)
})
