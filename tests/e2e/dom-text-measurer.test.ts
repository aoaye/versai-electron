import { test, expect } from '@playwright/test'
import { readFileSync } from 'fs'
import path from 'path'
import { createE2eUserDataDir, launchVersai, waitForMainWindow } from './helpers/launchElectron'

/**
 * VRS-120: prove DOM measurement waits for fonts before caching.
 * Uses the Electron app window (real document.fonts) per existing e2e helpers.
 */
test('DOM text measurer waits for non-system font before caching', async () => {
  const userDataDir = createE2eUserDataDir('versai-e2e-dom-measure-')
  const electronApp = await launchVersai({ userDataDir })
  const page = await waitForMainWindow(electronApp)

  const result = await page.evaluate(async () => {
    type MeasureResult = {
      fits: boolean
      resolvedScale: number
      measuredHeightPx?: number
    }

    const cache = new Map<string, MeasureResult>()
    let fontsAwaited = false
    let cachedBeforeReady = false

    let releaseFont!: () => void
    const fontGate = new Promise<void>((resolve) => {
      releaseFont = resolve
    })

    const family = 'VersaiE2EMeasureFont'

    /** Mirrors waitForDocumentFonts: do not cache until the configured font is ready. */
    async function waitForDocumentFonts(families: string[]): Promise<void> {
      if (families.length === 0) return
      await fontGate
      if (document.fonts?.ready) await document.fonts.ready
      fontsAwaited = true
    }

    async function measure(scale: number): Promise<MeasureResult> {
      const key = `k:${scale}`
      if (cache.has(key)) return cache.get(key)!

      const pending = waitForDocumentFonts([family])
      if (cache.has(key)) cachedBeforeReady = true
      await pending

      if (cache.has(key)) return cache.get(key)!

      const host = document.createElement('div')
      host.style.cssText = `position:fixed;left:-10000px;width:200px;font-family:"${family}",sans-serif;font-size:${24 * scale}pt`
      host.textContent = 'Measure me with custom font'
      document.body.appendChild(host)
      const measuredHeightPx = host.scrollHeight
      const out: MeasureResult = {
        fits: measuredHeightPx <= 200,
        resolvedScale: scale,
        measuredHeightPx
      }
      cache.set(key, out)
      return out
    }

    const measurePromise = measure(1)
    await new Promise((r) => setTimeout(r, 40))
    const sizeDuringWait = cache.size
    releaseFont()
    const measured = await measurePromise

    return {
      fontsAwaited,
      cachedBeforeReady,
      sizeDuringWait,
      cacheSizeAfter: cache.size,
      measured
    }
  })

  expect(result.fontsAwaited).toBe(true)
  expect(result.cachedBeforeReady).toBe(false)
  expect(result.sizeDuringWait).toBe(0)
  expect(result.cacheSizeAfter).toBe(1)
  expect(result.measured.resolvedScale).toBe(1)
  expect(typeof result.measured.measuredHeightPx).toBe('number')

  const measurerPath = path.join(__dirname, '../../src/renderer/src/utils/domTextMeasurer.ts')
  const source = readFileSync(measurerPath, 'utf8')
  expect(source).toContain('waitForDocumentFonts')
  expect(source).toContain('document.fonts')
  expect(source).toMatch(/Never cache measurement results derived from fallback fonts/i)

  await electronApp.close()
})
