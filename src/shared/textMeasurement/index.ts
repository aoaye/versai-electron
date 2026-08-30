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

export { paginateGeneratedContent } from './paginateGeneratedContent'
export type { PaginateGeneratedContentInput, PaginateSlideBase } from './paginateGeneratedContent'

export {
  authorityPageCountFromSlides,
  hashGeneratedContent,
  hashStringFnv1a,
  isGeneratedPageStale
} from './generatedPageHash'
export type { GeneratedPageIdentity } from './generatedPageHash'

export { resolveSlidePageGroup } from './resolveSlidePageGroup'
export type { SlidePageGroup } from './resolveSlidePageGroup'
