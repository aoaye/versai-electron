import React from 'react'
import type {
  MusicianChordViewModel,
  StageProfile,
  StageWidget,
  StageWidgetDataMap,
  WidgetDataResult
} from '../../../../shared/stageProfiles'
import { SlideStageContent } from '../workspace/SlideStageContent'
import type { ProjectSlide } from '../../../../shared/types'
import type { DisplayTemplate } from '../../../../shared/displayTemplates'
import { getSlideStageContentProps, shouldRenderSlideContent } from '../../utils/outputRenderGuards'
import { MusicianChordWidget } from './MusicianChordWidget'

function backgroundCss(profile: StageProfile): string {
  if (profile.background.mode === 'transparent') return 'transparent'
  if (profile.background.mode === 'custom') return profile.background.color
  return '#000000'
}

function resolveDisplayText(
  widget: StageWidget,
  data: WidgetDataResult<unknown> | undefined
): { text: string; muted: boolean } | null {
  if (!data) {
    if (widget.emptyPolicy === 'placeholder') {
      return { text: widget.emptyLabel ?? '—', muted: true }
    }
    return null
  }
  switch (data.status) {
    case 'live':
      return { text: typeof data.value === 'string' ? data.value : '—', muted: false }
    case 'empty':
      if (widget.emptyPolicy === 'placeholder') {
        return { text: widget.emptyLabel ?? '—', muted: true }
      }
      return null
    case 'missing':
      if (widget.degradationPolicy === 'show_degraded' || widget.emptyPolicy === 'placeholder') {
        return { text: widget.emptyLabel ?? '—', muted: true }
      }
      return null
    case 'degraded':
    case 'stale':
      if (widget.degradationPolicy === 'show_degraded') {
        return {
          text: typeof data.value === 'string' ? data.value : '—',
          muted: true
        }
      }
      if (widget.emptyPolicy === 'placeholder') {
        return { text: widget.emptyLabel ?? '—', muted: true }
      }
      return null
    default:
      return null
  }
}

function textStyleCss(
  widget: StageWidget,
  muted: boolean,
  opts?: { warning?: boolean }
): React.CSSProperties {
  const s = widget.textStyle
  const color = opts?.warning
    ? 'var(--status-warning, #f59e0b)'
    : muted
      ? 'rgba(255,255,255,0.35)'
      : (s.color ?? '#ffffff')
  const fontSize = s.fontSize
    ? widget.overflow === 'shrink'
      ? `min(${s.fontSize}px, 8vw)`
      : `${s.fontSize}px`
    : widget.overflow === 'shrink'
      ? 'min(4vw, 48px)'
      : undefined
  return {
    color,
    fontSize,
    fontFamily: s.fontFamily,
    fontWeight: s.bold ? 700 : 400,
    fontStyle: s.italic ? 'italic' : undefined,
    textDecoration: s.underline ? 'underline' : undefined,
    letterSpacing: s.letterSpacing,
    lineHeight: s.lineHeight,
    overflow: 'hidden',
    textOverflow: widget.overflow === 'ellipsis' ? 'ellipsis' : undefined,
    whiteSpace: 'pre-wrap',
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems:
      widget.boxStyle.verticalAlign === 'top'
        ? 'flex-start'
        : widget.boxStyle.verticalAlign === 'bottom'
          ? 'flex-end'
          : 'center',
    justifyContent:
      widget.boxStyle.horizontalAlign === 'left'
        ? 'flex-start'
        : widget.boxStyle.horizontalAlign === 'right'
          ? 'flex-end'
          : 'center',
    textAlign:
      widget.boxStyle.horizontalAlign === 'left'
        ? 'left'
        : widget.boxStyle.horizontalAlign === 'right'
          ? 'right'
          : 'center',
    backgroundColor: widget.boxStyle.backgroundColor,
    borderRadius: widget.boxStyle.borderRadius,
    opacity: widget.boxStyle.opacity,
    padding: typeof widget.boxStyle.padding === 'number' ? widget.boxStyle.padding : undefined
  }
}

export interface StageProfileCompositorProps {
  profile: StageProfile
  widgetData: StageWidgetDataMap
  /** Used when current_slide embeds the shared slide compositor. */
  activeLiveSlide?: ProjectSlide
  liveOutputText?: string
  isLiveScripture?: boolean
  template?: DisplayTemplate
  defaultPresentationFont?: 'sans' | 'serif' | 'mono' | 'outfit' | 'playfair'
  translationDisplay?: 'primary' | 'secondary' | 'both'
  isBlackout?: boolean
  isLogoOnly?: boolean
  isClear?: boolean
  playback?: {
    isPlaying: boolean
    currentTime: number
    isMuted: boolean
    isLooping: boolean
  }
}

export function StageProfileCompositor({
  profile,
  widgetData,
  activeLiveSlide,
  liveOutputText = '',
  isLiveScripture = false,
  template,
  defaultPresentationFont,
  translationDisplay,
  isBlackout = false,
  isLogoOnly = false,
  isClear = false,
  playback
}: StageProfileCompositorProps): React.JSX.Element {
  const widgets = [...profile.widgets].filter((w) => w.visible).sort((a, b) => a.zIndex - b.zIndex)

  return (
    <div
      className="w-screen h-screen overflow-hidden relative font-sans"
      style={{ background: backgroundCss(profile) }}
      data-testid="stage-profile-compositor"
      data-stage-profile-id={profile.id}
    >
      {widgets.map((widget) => {
        const data = widgetData[widget.id]
        const boxStyle: React.CSSProperties = {
          position: 'absolute',
          left: `${widget.x}%`,
          top: `${widget.y}%`,
          width: `${widget.w}%`,
          height: `${widget.h}%`,
          zIndex: widget.zIndex
        }

        if (widget.type === 'current_slide' && template) {
          const canRender = shouldRenderSlideContent({
            isBlackout,
            isLogoOnly,
            isClear,
            liveOutputText,
            activeLiveSlide
          })
          if (!canRender && widget.emptyPolicy === 'hide') return null
          if (!canRender) {
            return (
              <div key={widget.id} style={boxStyle} aria-label="Current slide">
                <div style={textStyleCss(widget, true)}>{widget.emptyLabel ?? '—'}</div>
              </div>
            )
          }
          return (
            <div
              key={widget.id}
              style={boxStyle}
              aria-label="Current slide"
              data-stage-widget={widget.type}
            >
              <SlideStageContent
                {...getSlideStageContentProps({
                  activeLiveSlide,
                  liveOutputText,
                  isLiveScripture,
                  translationDisplay,
                  template,
                  defaultPresentationFont,
                  playback
                })}
              />
            </div>
          )
        }

        if (widget.type === 'chords') {
          return (
            <div
              key={widget.id}
              style={boxStyle}
              aria-label="Musician chords"
              data-stage-widget={widget.type}
            >
              <MusicianChordWidget
                widget={widget}
                data={data as WidgetDataResult<MusicianChordViewModel> | undefined}
              />
            </div>
          )
        }

        const resolved = resolveDisplayText(widget, data)
        if (!resolved) return null
        const warning =
          widget.type === 'countdown' && resolved.text.startsWith('+') && !resolved.muted

        return (
          <div
            key={widget.id}
            style={boxStyle}
            aria-label={widget.type.replace(/_/g, ' ')}
            data-stage-widget={widget.type}
            data-widget-status={data?.status ?? 'empty'}
          >
            <div style={textStyleCss(widget, resolved.muted, { warning })}>{resolved.text}</div>
          </div>
        )
      })}
    </div>
  )
}
