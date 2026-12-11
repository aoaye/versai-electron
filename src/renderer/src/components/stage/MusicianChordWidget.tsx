import React from 'react'
import type {
  MusicianChordRow,
  MusicianChordToken,
  MusicianChordViewModel,
  StageWidget,
  WidgetDataResult
} from '../../../../shared/stageProfiles'

function ChordOverlay({
  chords,
  color
}: {
  chords: MusicianChordToken[]
  color: string
}): React.JSX.Element {
  const positioned = chords.some((c) => c.startOffset != null)
  if (!positioned) {
    return (
      <div className="font-mono whitespace-pre">
        {chords.map((c) => (c.unsupported ? `¿${c.rendered}` : c.rendered)).join('  ')}
      </div>
    )
  }
  return (
    <div className="relative min-h-[1.1em] font-mono" aria-hidden={false}>
      {chords.map((c) => {
        const offset = c.startOffset ?? 0
        return (
          <span
            key={c.chordId}
            className="absolute top-0 inline-block"
            style={{ left: `${Math.max(0, offset)}ch`, color }}
          >
            {c.unsupported ? `¿${c.rendered}` : c.rendered}
          </span>
        )
      })}
    </div>
  )
}

function ChordRowView({
  row,
  contentMode,
  color,
  fontSize,
  bold
}: {
  row: MusicianChordRow
  contentMode: MusicianChordViewModel['contentMode']
  color: string
  fontSize: number
  bold: boolean
}): React.JSX.Element {
  const kindClass =
    row.kind === 'current'
      ? 'text-white'
      : row.kind === 'suggestion'
        ? 'text-sky-300/80 border-l-2 border-sky-400/60 pl-2'
        : 'text-white/55'

  return (
    <div
      className={kindClass}
      data-chord-row-kind={row.kind}
      style={{
        fontSize: row.kind === 'current' ? fontSize : Math.max(12, fontSize * 0.75),
        color: row.kind === 'suggestion' ? undefined : color,
        fontWeight: bold && row.kind === 'current' ? 700 : 400,
        lineHeight: 1.25
      }}
    >
      {row.sectionLabel && row.kind !== 'current' ? (
        <div className="text-[10px] uppercase tracking-wide opacity-70 mb-0.5">
          {row.sectionLabel}
          {row.kind === 'suggestion' ? ' · suggestion' : ''}
        </div>
      ) : null}
      {row.performanceSummary && (
        <div className="text-[0.65em] opacity-80">{row.performanceSummary}</div>
      )}
      {contentMode !== 'lyrics' && row.chords.length > 0 ? (
        <ChordOverlay chords={row.chords} color={row.kind === 'suggestion' ? '#7dd3fc' : color} />
      ) : null}
      {contentMode !== 'chords' && !row.instrumentalOnly ? (
        <div className="whitespace-pre-wrap">{row.lyricText}</div>
      ) : null}
      {contentMode === 'chords' && row.instrumentalOnly && row.chords.length === 0 ? (
        <div>·</div>
      ) : null}
    </div>
  )
}

export function MusicianChordWidget({
  widget,
  data
}: {
  widget: StageWidget
  data: WidgetDataResult<MusicianChordViewModel> | undefined
}): React.JSX.Element | null {
  if (!data) {
    if (widget.emptyPolicy === 'placeholder') {
      return (
        <div className="h-full w-full flex items-center justify-center text-white/35 text-sm">
          {widget.emptyLabel ?? '—'}
        </div>
      )
    }
    return null
  }

  if (data.status === 'empty') {
    if (widget.emptyPolicy === 'placeholder') {
      return (
        <div className="h-full w-full flex items-center justify-center text-white/35 text-sm">
          {widget.emptyLabel ?? '—'}
        </div>
      )
    }
    return null
  }

  if (data.status === 'missing') {
    if (widget.degradationPolicy === 'show_degraded' || widget.emptyPolicy === 'placeholder') {
      return (
        <div
          className="h-full w-full flex items-center justify-center text-sm text-amber-400/90 px-2 text-center"
          data-widget-status="missing"
        >
          {data.reason || widget.emptyLabel || 'Chords unavailable'}
        </div>
      )
    }
    return null
  }

  const model = data.value
  if (!model || model.rows.length === 0) {
    const reason = 'reason' in data ? data.reason : undefined
    if (widget.degradationPolicy === 'show_degraded') {
      return (
        <div
          className="h-full w-full flex items-center justify-center text-sm text-amber-400/90 px-2 text-center"
          data-widget-status={data.status}
        >
          {model?.banner ?? reason ?? widget.emptyLabel ?? '—'}
        </div>
      )
    }
    if (widget.emptyPolicy === 'placeholder') {
      return (
        <div className="h-full w-full flex items-center justify-center text-white/35 text-sm">
          {widget.emptyLabel ?? '—'}
        </div>
      )
    }
    return null
  }

  const fontSize = widget.textStyle.fontSize ?? 22
  const color = widget.textStyle.color ?? '#ffffff'

  return (
    <div
      className="h-full w-full overflow-hidden flex flex-col gap-1 p-1"
      data-testid="musician-chord-widget"
      data-widget-status={data.status}
      style={{
        fontFamily: widget.textStyle.fontFamily ?? 'ui-monospace, monospace',
        backgroundColor: widget.boxStyle.backgroundColor,
        borderRadius: widget.boxStyle.borderRadius,
        opacity: widget.boxStyle.opacity,
        padding: typeof widget.boxStyle.padding === 'number' ? widget.boxStyle.padding : undefined
      }}
    >
      {model.banner ? (
        <div className="text-[10px] text-amber-400/90 shrink-0" role="status">
          {model.banner}
        </div>
      ) : null}
      <div className="flex-1 overflow-auto space-y-2 min-h-0">
        {model.rows.map((row) => (
          <ChordRowView
            key={`${row.kind}:${row.occurrenceId}:${row.lineId}`}
            row={row}
            contentMode={model.contentMode}
            color={color}
            fontSize={fontSize}
            bold={Boolean(widget.textStyle.bold)}
          />
        ))}
      </div>
    </div>
  )
}
