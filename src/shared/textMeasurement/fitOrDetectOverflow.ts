import type { DisplayTemplateFitPriority, DisplayTemplateRegion } from '../displayTemplates/types'
import { documentPlainText } from '../slideDocuments/richText/positions'
import type { RichTextDocument } from '../slideDocuments/types'
import type {
  FitOrDetectOverflowInput,
  FitOrDetectOverflowResult,
  TextMeasureBoxPx,
  TextMeasureResult,
  TextMeasurer
} from './types'

function collectFontSizes(content: RichTextDocument, regionPreferredPt: number): number[] {
  const sizes: number[] = [regionPreferredPt]
  for (const block of content.blocks) {
    for (const span of block.spans) {
      for (const mark of span.marks ?? []) {
        if (mark.type === 'fontSize' && mark.value > 0) sizes.push(mark.value)
      }
    }
  }
  return sizes
}

/**
 * Lowest allowed scale so every region preferred size and span fontSize stays ≥ minSizePt.
 */
export function computeMinResolvedScale(
  content: RichTextDocument | RichTextDocument[],
  region: DisplayTemplateRegion
): number {
  const docs = Array.isArray(content) ? content : [content]
  const minPt = Math.max(0, region.minSizePt)
  let floor = 0
  for (const doc of docs) {
    for (const size of collectFontSizes(doc, region.preferredSizePt)) {
      if (size > 0) floor = Math.max(floor, minPt / size)
    }
  }
  if (!(floor > 0)) return 0
  return Math.min(1, floor)
}

/**
 * Effective shrink floor for auto-fit given fitPriority.
 * - minimize-pages: full range down to span/region floors
 * - balanced: midpoint between preferred (1) and floor
 * - preserve-font: stay near preferred; only the top quarter of the shrink range
 */
export function effectiveAutoFitFloor(
  absoluteMinScale: number,
  fitPriority: DisplayTemplateFitPriority
): number {
  const lo = Math.min(1, Math.max(0, absoluteMinScale))
  if (fitPriority === 'minimize-pages') return lo
  if (fitPriority === 'balanced') return lo + (1 - lo) * 0.5
  // preserve-font
  return lo + (1 - lo) * 0.75
}

function isEmptyContent(doc: RichTextDocument): boolean {
  return documentPlainText(doc).trim().length === 0
}

async function measureOne(
  measurer: TextMeasurer,
  content: RichTextDocument,
  region: DisplayTemplateRegion,
  boxPx: TextMeasureBoxPx,
  scale: number
): Promise<TextMeasureResult> {
  return await Promise.resolve(measurer.measureTextBlock(content, region, boxPx, scale))
}

async function fitsAllAtScale(
  docs: RichTextDocument[],
  region: DisplayTemplateRegion,
  boxPx: TextMeasureBoxPx,
  measurer: TextMeasurer,
  scale: number
): Promise<{ fits: boolean; worst: TextMeasureResult }> {
  let worst: TextMeasureResult = { fits: true, resolvedScale: scale, measuredHeightPx: 0 }
  for (const doc of docs) {
    if (isEmptyContent(doc)) continue
    const result = await measureOne(measurer, doc, region, boxPx, scale)
    if (
      !worst.measuredHeightPx ||
      (result.measuredHeightPx ?? 0) >= (worst.measuredHeightPx ?? 0)
    ) {
      worst = result
    }
    if (!result.fits) {
      return { fits: false, worst: result }
    }
  }
  return { fits: true, worst }
}

/**
 * Honour sizeMode / floors / fitPriority. Returns evidence + one group-level scale.
 * Never mutates template preferred/min sizes and never invents pages (VRS-121).
 */
export async function fitOrDetectOverflow(
  input: FitOrDetectOverflowInput
): Promise<FitOrDetectOverflowResult> {
  const docs = (Array.isArray(input.content) ? input.content : [input.content]).filter(Boolean)
  const boxPx: TextMeasureBoxPx = {
    width: Math.max(0, input.box.width),
    height: Math.max(0, input.box.height)
  }
  const { region, measurer } = input
  const sizeMode = region.sizeMode
  const fitPriority = region.fitPriority

  const base: Omit<
    FitOrDetectOverflowResult,
    'fits' | 'resolvedScale' | 'overflowPosition' | 'measuredHeightPx'
  > = {
    sizeMode,
    fitPriority,
    ...(input.sourceGroupId ? { sourceGroupId: input.sourceGroupId } : {})
  }

  if (boxPx.width <= 0 || boxPx.height <= 0) {
    return {
      ...base,
      fits: false,
      resolvedScale: 1,
      overflowPosition: docs[0] ? { blockIndex: 0, offset: 0 } : undefined
    }
  }

  if (docs.length === 0 || docs.every(isEmptyContent)) {
    return { ...base, fits: true, resolvedScale: 1, measuredHeightPx: 0 }
  }

  if (sizeMode === 'fixed') {
    const { fits, worst } = await fitsAllAtScale(docs, region, boxPx, measurer, 1)
    return {
      ...base,
      fits,
      resolvedScale: 1,
      overflowPosition: fits ? undefined : worst.overflowPosition,
      measuredHeightPx: worst.measuredHeightPx
    }
  }

  // auto-fit
  const absoluteMin = computeMinResolvedScale(docs, region)
  const floor = effectiveAutoFitFloor(absoluteMin, fitPriority)

  const atPreferred = await fitsAllAtScale(docs, region, boxPx, measurer, 1)
  if (atPreferred.fits) {
    return {
      ...base,
      fits: true,
      resolvedScale: 1,
      measuredHeightPx: atPreferred.worst.measuredHeightPx
    }
  }

  // Binary search largest scale in [floor, 1] that fits every content in the group.
  let low = floor
  let high = 1
  let best = floor
  let bestMeasure = atPreferred.worst
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2
    const trial = await fitsAllAtScale(docs, region, boxPx, measurer, mid)
    if (trial.fits) {
      best = mid
      bestMeasure = trial.worst
      low = mid
    } else {
      high = mid
      bestMeasure = trial.worst
    }
  }

  const atBest = await fitsAllAtScale(docs, region, boxPx, measurer, best)
  return {
    ...base,
    fits: atBest.fits,
    resolvedScale: best,
    overflowPosition: atBest.fits
      ? undefined
      : (atBest.worst.overflowPosition ?? bestMeasure.overflowPosition),
    measuredHeightPx: atBest.worst.measuredHeightPx ?? bestMeasure.measuredHeightPx
  }
}
