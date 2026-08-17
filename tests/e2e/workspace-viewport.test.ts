import { test, expect } from '@playwright/test'
import { dismissLaunchOverlay, launchVersai, waitForMainWindow } from './helpers/launchElectron'

const VIEWPORTS = [
  { width: 850, height: 650, overflowOwnedBy: 'VRS-090' as const },
  { width: 1024, height: 768, overflowOwnedBy: 'VRS-090' as const },
  { width: 1920, height: 1080, overflowOwnedBy: null }
]

test.describe('workspace viewport matrix', () => {
  for (const size of VIEWPORTS) {
    const title = `${size.width}x${size.height} has no horizontal overflow`

    test(title, async () => {
      if (size.overflowOwnedBy) {
        test.fixme(true, `${size.overflowOwnedBy}: layout currently overflows at ${size.width}px`)
      }

      const app = await launchVersai()
      try {
        const page = await waitForMainWindow(app)
        await page.setViewportSize({ width: size.width, height: size.height })
        await dismissLaunchOverlay(page)

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth
        }))
        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth)
      } finally {
        await app.close()
      }
    })
  }
})
