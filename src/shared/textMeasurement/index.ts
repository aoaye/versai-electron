export type {
  FitOrDetectOverflowInput,
  FitOrDetectOverflowResult,
  TextMeasureBoxPx,
  TextMeasureResult,
  TextMeasurer,
  DocumentPosition
} from './types'

export {
  computeMinResolvedScale,
  effectiveAutoFitFloor,
  fitOrDetectOverflow
} from './fitOrDetectOverflow'

export {
  createFakeTextMeasurer,
  effectiveSpanSizesPt,
  estimateFakeHeightPx
} from './fakeTextMeasurer'
export type { FakeTextMeasurerPolicy } from './fakeTextMeasurer'

export { fitGeneratedSlideContent, fitGeneratedSlideGroup } from './fitGeneratedSlideContent'
export type {
  FitGeneratedSlideContentInput,
  FitGeneratedSlideContentResult,
  GeneratedFitSlideBase
} from './fitGeneratedSlideContent'
