import type { LyricTrackingDocument } from '../lyricTracking/types'
import type { PersistedSongStructure } from '../songModel'
import type { ProjectSlide } from '../types'
import { isScriptureSlide } from '../scriptureSlide'
import type { StageWidget, WidgetDataResult } from './types'
import { buildMusicianChordViewModel } from './chordWidget'

export type StageSelectorContext = {
  liveSlideId: string
  liveSlides: ProjectSlide[]
  /** Optional lyric tracking for the live song; absent → next_section / chords missing. */
  lyricTracking?: LyricTrackingDocument | null
  /** Canonical song structure for chord anchors (VRS-183). */
  songStructure?: PersistedSongStructure | null
  /** Adaptive lyric suggestion slide id — decorate only. */
  suggestedSlideId?: string | null
  /** Optional agenda-item display key override for chords. */
  itemDisplayKey?: string | null
  /** Agenda / slide notes for the live item. */
  itemNotes?: string | null
  slideNotes?: string | null
  currentTime: Date
  /** Service clock elapsed ms; null when no ACTIVE run. */
  serviceElapsedMs?: number | null
  isTimerActive: boolean
  countdownTimeLeft?: number
  /** Temporary operator message (runtime → VRS-177). */
  operatorMessage?: string | null
  /** Per-output translation display preference. */
  translationDisplay?: 'primary' | 'secondary' | 'both'
}

function slideText(
  slide: ProjectSlide | undefined,
  translationDisplay: 'primary' | 'secondary' | 'both' = 'primary'
): string {
  if (!slide) return ''
  if (isScriptureSlide(slide) && slide.scripture) {
    const primary = slide.scripture.primary.text.trim()
    const secondary = slide.scripture.secondary?.text.trim() ?? ''
    if (translationDisplay === 'secondary' && secondary) return secondary
    if (translationDisplay === 'both' && secondary) return `${primary}\n${secondary}`
    if (primary) return primary
  }
  if (slide.roleContent?.body?.trim()) return slide.roleContent.body.trim()
  return (slide.text ?? '').trim()
}

function scriptureReference(
  slide: ProjectSlide | undefined,
  translationDisplay: 'primary' | 'secondary' | 'both' = 'primary'
): string {
  if (!slide || !isScriptureSlide(slide)) return ''
  if (translationDisplay === 'secondary' && slide.scripture?.secondary?.reference?.trim()) {
    return slide.scripture.secondary.reference.trim()
  }
  const fromRole = slide.roleContent?.reference?.trim()
  if (fromRole) return fromRole
  const primary = slide.scripture?.primary?.reference?.trim()
  if (primary) return primary
  return ''
}

export function selectCurrentSlide(ctx: StageSelectorContext): WidgetDataResult {
  const slide = ctx.liveSlides.find((s) => s.id === ctx.liveSlideId)
  const text = slideText(slide, ctx.translationDisplay)
  if (!slide) return { status: 'empty' }
  if (!text) return { status: 'empty' }
  return { status: 'live', value: text }
}

export function selectNextSlide(ctx: StageSelectorContext): WidgetDataResult {
  if (!ctx.liveSlides.length || !ctx.liveSlideId) return { status: 'empty' }
  const index = ctx.liveSlides.findIndex((s) => s.id === ctx.liveSlideId)
  if (index < 0) return { status: 'missing', reason: 'Live slide not in deck' }
  const next = ctx.liveSlides[index + 1]
  if (!next) return { status: 'empty' }
  const text = slideText(next, ctx.translationDisplay)
  if (!text) return { status: 'empty' }
  return { status: 'live', value: text }
}

export function selectNextSection(ctx: StageSelectorContext): WidgetDataResult {
  const doc = ctx.lyricTracking
  if (doc) {
    const trackingSlide = doc.slidesById[ctx.liveSlideId]
    if (!trackingSlide) {
      return { status: 'missing', reason: 'Live slide not in lyric tracking document' }
    }
    const occurrence = doc.occurrencesById[trackingSlide.occurrenceId]
    if (!occurrence?.nextOccurrenceId) {
      return { status: 'empty' }
    }
    const nextOcc = doc.occurrencesById[occurrence.nextOccurrenceId]
    if (!nextOcc) {
      return { status: 'stale', value: '', reason: 'Next occurrence id missing from document' }
    }
    const label = nextOcc.label?.trim() || nextOcc.type
    return { status: 'live', value: label }
  }

  // Fallback: structured roleContent.section along the live deck (not body-text parsing).
  if (!ctx.liveSlides.length || !ctx.liveSlideId) return { status: 'empty' }
  const index = ctx.liveSlides.findIndex((s) => s.id === ctx.liveSlideId)
  if (index < 0) return { status: 'missing', reason: 'Live slide not in deck' }
  const currentSection = ctx.liveSlides[index]?.roleContent?.section?.trim() ?? ''
  for (let i = index + 1; i < ctx.liveSlides.length; i += 1) {
    const section = ctx.liveSlides[i]?.roleContent?.section?.trim()
    if (section && section !== currentSection) {
      return { status: 'live', value: section }
    }
  }
  return { status: 'empty' }
}

export function selectSpeakerNotes(ctx: StageSelectorContext): WidgetDataResult {
  const notes = (ctx.itemNotes ?? ctx.slideNotes ?? '').trim()
  if (!notes) return { status: 'empty' }
  return { status: 'live', value: notes }
}

export function selectWallClock(ctx: StageSelectorContext): WidgetDataResult {
  const formatted = ctx.currentTime.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  })
  return { status: 'live', value: formatted }
}

export function selectServiceElapsed(ctx: StageSelectorContext): WidgetDataResult {
  if (ctx.serviceElapsedMs == null) {
    return { status: 'empty' }
  }
  if (ctx.serviceElapsedMs < 0) {
    return {
      status: 'degraded',
      value: '0:00',
      reason: 'Negative service elapsed'
    }
  }
  const totalSec = Math.floor(ctx.serviceElapsedMs / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const value =
    h > 0
      ? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
      : `${m}:${s.toString().padStart(2, '0')}`
  return { status: 'live', value }
}

export function selectCountdown(ctx: StageSelectorContext): WidgetDataResult {
  if (!ctx.isTimerActive || ctx.countdownTimeLeft === undefined) {
    return { status: 'empty' }
  }
  const isNegative = ctx.countdownTimeLeft < 0
  const absTime = Math.abs(ctx.countdownTimeLeft)
  const m = Math.floor(absTime / 60)
  const s = absTime % 60
  const value = `${isNegative ? '+' : ''}${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  return { status: 'live', value }
}

export function selectOperatorMessage(ctx: StageSelectorContext): WidgetDataResult {
  const message = (ctx.operatorMessage ?? '').trim()
  if (!message) {
    // Runtime delivery is VRS-177; widget stays honest empty/degraded until then.
    return { status: 'empty' }
  }
  return { status: 'live', value: message }
}

export function selectScriptureReference(ctx: StageSelectorContext): WidgetDataResult {
  const slide = ctx.liveSlides.find((s) => s.id === ctx.liveSlideId)
  const ref = scriptureReference(slide, ctx.translationDisplay)
  if (!ref) return { status: 'empty' }
  return { status: 'live', value: ref }
}

export function selectWidgetData(
  type: import('./types').StageWidgetType,
  ctx: StageSelectorContext,
  widget?: StageWidget
): WidgetDataResult<unknown> {
  switch (type) {
    case 'current_slide':
      return selectCurrentSlide(ctx)
    case 'next_slide':
      return selectNextSlide(ctx)
    case 'next_section':
      return selectNextSection(ctx)
    case 'speaker_notes':
      return selectSpeakerNotes(ctx)
    case 'wall_clock':
      return selectWallClock(ctx)
    case 'service_elapsed':
      return selectServiceElapsed(ctx)
    case 'countdown':
      return selectCountdown(ctx)
    case 'operator_message':
      return selectOperatorMessage(ctx)
    case 'scripture_reference':
      return selectScriptureReference(ctx)
    case 'chords':
      return buildMusicianChordViewModel({
        structure: ctx.songStructure,
        lyricTracking: ctx.lyricTracking,
        liveSlideId: ctx.liveSlideId,
        suggestedSlideId: ctx.suggestedSlideId,
        options: widget?.chordOptions,
        itemDisplayKey: ctx.itemDisplayKey
      })
    default: {
      const _exhaustive: never = type
      return { status: 'missing', reason: `Unhandled widget type: ${String(_exhaustive)}` }
    }
  }
}

export function buildStageWidgetDataMap(
  profile: import('./types').StageProfile,
  ctx: StageSelectorContext
): import('./types').StageWidgetDataMap {
  const map: import('./types').StageWidgetDataMap = {}
  for (const widget of profile.widgets) {
    if (!widget.visible) continue
    map[widget.id] = selectWidgetData(widget.type, ctx, widget)
  }
  return map
}
