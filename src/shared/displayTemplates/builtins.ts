import { DEFAULT_REFERENCE_HEIGHT, DEFAULT_REFERENCE_WIDTH } from '../slideDocuments/types'
import { cloneJson } from './clone'
import type { DisplayTemplate, DisplayTemplateRegion, TemplateEdges } from './types'
import { DISPLAY_TEMPLATE_FORMAT_VERSION, ZERO_EDGES } from './types'

export const BUILTIN_TEMPLATE_IDS = {
  scriptureFullscreen: 'scripture-fullscreen',
  scriptureLowerThird: 'scripture-lower-third',
  presentationFullscreen: 'presentation-fullscreen',
  lowerThird: 'lower-third',
  stageConfidence: 'stage-confidence'
} as const

function edges(all: number): TemplateEdges {
  return { top: all, right: all, bottom: all, left: all }
}

function region(
  partial: Omit<
    DisplayTemplateRegion,
    'textStyle' | 'boxStyle' | 'fitPriority' | 'sizeMode' | 'minSizePt'
  > &
    Partial<
      Pick<
        DisplayTemplateRegion,
        'textStyle' | 'boxStyle' | 'fitPriority' | 'sizeMode' | 'minSizePt'
      >
    >
): DisplayTemplateRegion {
  return {
    textStyle: { color: '#ffffff' },
    boxStyle: {},
    sizeMode: 'fixed',
    minSizePt: 12,
    fitPriority: 'balanced',
    ...partial
  }
}

function builtinBase(
  id: string,
  name: string,
  regions: DisplayTemplateRegion[],
  background: DisplayTemplate['background'] = { mode: 'theme' }
): DisplayTemplate {
  return {
    id,
    name,
    formatVersion: DISPLAY_TEMPLATE_FORMAT_VERSION,
    isBuiltIn: true,
    revision: 1,
    referenceWidth: DEFAULT_REFERENCE_WIDTH,
    referenceHeight: DEFAULT_REFERENCE_HEIGHT,
    aspectPolicy: 'scale',
    safeArea: ZERO_EDGES,
    regions,
    background,
    splitRules: {}
  }
}

export const SCRIPTURE_FULLSCREEN: DisplayTemplate = builtinBase(
  BUILTIN_TEMPLATE_IDS.scriptureFullscreen,
  'Scripture Full Screen',
  [
    region({
      id: 'reference',
      role: 'reference',
      x: 5,
      y: 18,
      w: 90,
      h: 10,
      padding: ZERO_EDGES,
      horizontalAlign: 'center',
      verticalAlign: 'end',
      visible: true,
      zIndex: 2,
      preferredSizePt: 28,
      textStyle: { color: '#38bdf8', bold: true }
    }),
    region({
      id: 'body',
      role: 'body',
      x: 5,
      y: 28,
      w: 90,
      h: 54,
      padding: edges(2),
      horizontalAlign: 'center',
      verticalAlign: 'center',
      visible: true,
      zIndex: 1,
      preferredSizePt: 64,
      textStyle: { color: '#ffffff', bold: true }
    })
  ]
)

export const SCRIPTURE_LOWER_THIRD: DisplayTemplate = builtinBase(
  BUILTIN_TEMPLATE_IDS.scriptureLowerThird,
  'Scripture Lower Third',
  [
    region({
      id: 'reference',
      role: 'reference',
      x: 5,
      y: 72,
      w: 90,
      h: 6,
      padding: ZERO_EDGES,
      horizontalAlign: 'center',
      verticalAlign: 'end',
      visible: true,
      zIndex: 3,
      preferredSizePt: 22,
      textStyle: { color: '#38bdf8', bold: true }
    }),
    region({
      id: 'body',
      role: 'body',
      x: 0,
      y: 78,
      w: 100,
      h: 22,
      padding: { top: 4, right: 5, bottom: 8, left: 5 },
      horizontalAlign: 'center',
      verticalAlign: 'start',
      visible: true,
      zIndex: 2,
      preferredSizePt: 42,
      textStyle: { color: '#ffffff', bold: true },
      boxStyle: {
        backgroundColor: 'rgba(0,0,0,0.75)'
      }
    })
  ],
  { mode: 'theme' }
)

export const PRESENTATION_FULLSCREEN: DisplayTemplate = builtinBase(
  BUILTIN_TEMPLATE_IDS.presentationFullscreen,
  'Presentation Full Screen',
  [
    region({
      id: 'body',
      role: 'body',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      padding: edges(5),
      horizontalAlign: 'center',
      verticalAlign: 'center',
      visible: true,
      zIndex: 1,
      preferredSizePt: 64,
      textStyle: { color: '#ffffff', bold: true }
    }),
    region({
      id: 'title',
      role: 'title',
      x: 5,
      y: 8,
      w: 90,
      h: 12,
      padding: ZERO_EDGES,
      horizontalAlign: 'center',
      verticalAlign: 'center',
      visible: false,
      zIndex: 2,
      preferredSizePt: 36,
      textStyle: { color: '#ffffff', bold: true }
    }),
    region({
      id: 'section',
      role: 'section',
      x: 5,
      y: 4,
      w: 90,
      h: 6,
      padding: ZERO_EDGES,
      horizontalAlign: 'center',
      verticalAlign: 'center',
      visible: false,
      zIndex: 2,
      preferredSizePt: 22,
      textStyle: { color: '#94a3b8', bold: true }
    }),
    region({
      id: 'caption',
      role: 'caption',
      x: 5,
      y: 88,
      w: 90,
      h: 8,
      padding: ZERO_EDGES,
      horizontalAlign: 'center',
      verticalAlign: 'center',
      visible: false,
      zIndex: 2,
      preferredSizePt: 20,
      textStyle: { color: '#e2e8f0' }
    })
  ]
)

export const LOWER_THIRD: DisplayTemplate = builtinBase(
  BUILTIN_TEMPLATE_IDS.lowerThird,
  'Lower Third',
  [
    region({
      id: 'body',
      role: 'body',
      x: 0,
      y: 72,
      w: 100,
      h: 28,
      padding: { top: 8, right: 5, bottom: 8, left: 5 },
      horizontalAlign: 'center',
      verticalAlign: 'end',
      visible: true,
      zIndex: 2,
      preferredSizePt: 42,
      textStyle: { color: '#ffffff', bold: true },
      boxStyle: {
        backgroundColor: 'rgba(0,0,0,0.85)'
      }
    }),
    region({
      id: 'title',
      role: 'title',
      x: 5,
      y: 68,
      w: 90,
      h: 6,
      padding: ZERO_EDGES,
      horizontalAlign: 'center',
      verticalAlign: 'end',
      visible: false,
      zIndex: 3,
      preferredSizePt: 24,
      textStyle: { color: '#38bdf8', bold: true }
    }),
    region({
      id: 'caption',
      role: 'caption',
      x: 5,
      y: 92,
      w: 90,
      h: 6,
      padding: ZERO_EDGES,
      horizontalAlign: 'center',
      verticalAlign: 'start',
      visible: false,
      zIndex: 3,
      preferredSizePt: 18,
      textStyle: { color: '#e2e8f0' }
    })
  ],
  { mode: 'theme' }
)

export const STAGE_CONFIDENCE: DisplayTemplate = builtinBase(
  BUILTIN_TEMPLATE_IDS.stageConfidence,
  'Stage Confidence',
  [
    region({
      id: 'body',
      role: 'body',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      padding: edges(6),
      horizontalAlign: 'center',
      verticalAlign: 'center',
      visible: true,
      zIndex: 1,
      preferredSizePt: 56,
      textStyle: { color: '#ffffff', bold: true }
    }),
    region({
      id: 'speaker',
      role: 'speaker',
      x: 5,
      y: 88,
      w: 90,
      h: 8,
      padding: ZERO_EDGES,
      horizontalAlign: 'center',
      verticalAlign: 'center',
      visible: false,
      zIndex: 2,
      preferredSizePt: 24,
      textStyle: { color: '#94a3b8' }
    })
  ],
  { mode: 'black' }
)

export const BUILTIN_DISPLAY_TEMPLATES: readonly DisplayTemplate[] = Object.freeze([
  SCRIPTURE_FULLSCREEN,
  SCRIPTURE_LOWER_THIRD,
  PRESENTATION_FULLSCREEN,
  LOWER_THIRD,
  STAGE_CONFIDENCE
])

export function getBuiltinDisplayTemplate(id: string): DisplayTemplate | undefined {
  return BUILTIN_DISPLAY_TEMPLATES.find((t) => t.id === id)
}

export function cloneBuiltinDisplayTemplate(id: string): DisplayTemplate | undefined {
  const found = getBuiltinDisplayTemplate(id)
  return found ? cloneJson(found) : undefined
}
