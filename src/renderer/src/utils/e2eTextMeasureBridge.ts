/**
 * Thin e2e bridge so Playwright can exercise production createDomTextMeasurer /
 * waitForDocumentFonts without reimplementing them in page.evaluate.
 */
import { createDomTextMeasurer, waitForDocumentFonts } from './domTextMeasurer'

export interface VersaiTextMeasureE2eBridge {
  createDomTextMeasurer: typeof createDomTextMeasurer
  waitForDocumentFonts: typeof waitForDocumentFonts
}

declare global {
  interface Window {
    __versaiTextMeasure?: VersaiTextMeasureE2eBridge
  }
}

export function installTextMeasureE2eBridge(): void {
  window.__versaiTextMeasure = {
    createDomTextMeasurer,
    waitForDocumentFonts
  }
}
