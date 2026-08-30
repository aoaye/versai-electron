import { test, expect } from '@playwright/test'
import { readFileSync, existsSync } from 'fs'
import { createE2eUserDataDir, launchVersai, waitForMainWindow } from './helpers/launchElectron'

function loadTestFontBytes(): number[] {
  const candidates = [
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf'
  ]
  for (const path of candidates) {
    if (existsSync(path)) return Array.from(readFileSync(path))
  }
  throw new Error('No system TTF found for DOM measurer e2e font fixture')
}

/**
 * VRS-120: exercise production createDomTextMeasurer / waitForDocumentFonts
 * via the renderer e2e bridge — prove fonts must be ready before cache writes
 * and that fallback-font metrics are not cached as success.
 */
test('production DOM text measurer waits for fonts and skips fallback cache', async () => {
  const userDataDir = createE2eUserDataDir('versai-e2e-dom-measure-')
  const electronApp = await launchVersai({ userDataDir })
  const page = await waitForMainWindow(electronApp)
  const fontBytes = loadTestFontBytes()

  await page.waitForFunction(() => Boolean(window.__versaiTextMeasure), null, {
    timeout: 20000
  })

  const result = await page.evaluate(async (bytes) => {
    const bridge = window.__versaiTextMeasure
    if (!bridge) {
      return { ok: false as const, reason: 'missing __versaiTextMeasure bridge' }
    }

    const family = 'VersaiE2EMeasureFont'
    const missingFamily = 'VersaiMissingFontXYZ_never_exists'

    type Region = {
      id: string
      role: 'body'
      x: number
      y: number
      w: number
      h: number
      padding: { top: number; right: number; bottom: number; left: number }
      horizontalAlign: 'start'
      verticalAlign: 'start'
      visible: true
      zIndex: number
      preferredSizePt: number
      minSizePt: number
      sizeMode: 'auto-fit'
      fitPriority: 'minimize-pages'
      textStyle: { fontFamily: string; color: string }
      boxStyle: Record<string, never>
    }

    const makeRegion = (fontFamily: string): Region => ({
      id: 'body',
      role: 'body',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      horizontalAlign: 'start',
      verticalAlign: 'start',
      visible: true,
      zIndex: 1,
      preferredSizePt: 24,
      minSizePt: 12,
      sizeMode: 'auto-fit',
      fitPriority: 'minimize-pages',
      textStyle: { fontFamily, color: '#000' },
      boxStyle: {}
    })

    const content = {
      blocks: [{ type: 'paragraph' as const, spans: [{ text: 'Measure me with custom font' }] }]
    }
    const box = { width: 400, height: 200 }
    const measurerOpts = { referenceWidth: 1920, containerWidth: 1920 }

    // 1) Missing family: wait fails, measure must not cache fallback metrics
    const waitMissing = await bridge.waitForDocumentFonts([missingFamily])
    const missingMeasurer = bridge.createDomTextMeasurer(measurerOpts)
    await missingMeasurer.measureTextBlock(content, makeRegion(missingFamily), box, 1)
    const missingCacheSize = missingMeasurer.cacheSize()

    // 2) Measure while font is not yet registered — no cache entry
    const pendingMeasurer = bridge.createDomTextMeasurer(measurerOpts)
    await pendingMeasurer.measureTextBlock(content, makeRegion(family), box, 1)
    const sizeBeforeFontReady = pendingMeasurer.cacheSize()
    const waitBeforeLoad = await bridge.waitForDocumentFonts([family])

    // 3) Register + load real font bytes, then measure — cache allowed
    const face = new FontFace(family, new Uint8Array(bytes).buffer)
    document.fonts.add(face)
    await face.load()
    await document.fonts.ready

    const waitLoaded = await bridge.waitForDocumentFonts([family])
    const successMeasurer = bridge.createDomTextMeasurer(measurerOpts)

    // Gate fonts.load to prove production wait path holds cache empty until ready
    const fonts = document.fonts
    const originalLoad = fonts.load.bind(fonts)
    let releaseLoad!: () => void
    const loadGate = new Promise<void>((resolve) => {
      releaseLoad = resolve
    })
    let loadStarted = false
    fonts.load = async (font: string, text?: string) => {
      if (font.includes(family)) {
        loadStarted = true
        await loadGate
      }
      return originalLoad(font, text)
    }

    const gatedMeasurer = bridge.createDomTextMeasurer(measurerOpts)
    const measurePromise = gatedMeasurer.measureTextBlock(content, makeRegion(family), box, 1)
    await new Promise((r) => setTimeout(r, 50))
    const sizeDuringWait = gatedMeasurer.cacheSize()
    releaseLoad()
    const measured = await measurePromise
    fonts.load = originalLoad

    await successMeasurer.measureTextBlock(content, makeRegion(family), box, 1)

    return {
      ok: true as const,
      waitMissing,
      missingCacheSize,
      sizeBeforeFontReady,
      waitBeforeLoad,
      waitLoaded,
      loadStarted,
      sizeDuringWait,
      cacheSizeAfterGated: gatedMeasurer.cacheSize(),
      cacheSizeAfterSuccess: successMeasurer.cacheSize(),
      measured
    }
  }, fontBytes)

  expect(result.ok).toBe(true)
  if (!result.ok) return

  expect(result.waitMissing).toBe(false)
  expect(result.missingCacheSize).toBe(0)
  expect(result.sizeBeforeFontReady).toBe(0)
  expect(result.waitBeforeLoad).toBe(false)
  expect(result.waitLoaded).toBe(true)
  expect(result.loadStarted).toBe(true)
  expect(result.sizeDuringWait).toBe(0)
  expect(result.cacheSizeAfterGated).toBe(1)
  expect(result.cacheSizeAfterSuccess).toBe(1)
  expect(result.measured.resolvedScale).toBe(1)
  expect(typeof result.measured.measuredHeightPx).toBe('number')

  await electronApp.close()
})
