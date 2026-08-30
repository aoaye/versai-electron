import React from 'react'
import type { TextStyle } from '@shared/slideDocuments'
import type { ScriptureSlideBlock } from '../../../../shared/types'

export interface ScriptureSlideBodyProps {
  primary: ScriptureSlideBlock
  secondary?: ScriptureSlideBlock
  combinedReference?: string
  arrangement: 'stacked' | 'side-by-side' | 'reference-view'
  compact?: boolean
  /** @deprecated Prefer template regions; kept for dual-arrangement tests. */
  lowerThird?: boolean
  /** When false, reference lines are omitted (rendered by a separate template region). */
  showReference?: boolean
  textStyle?: TextStyle
}

function ReferenceLine({
  text,
  compact,
  lowerThird,
  inheritSize
}: {
  text: string
  compact?: boolean
  lowerThird?: boolean
  inheritSize?: boolean
}): React.ReactElement {
  return (
    <span
      className={`tracking-wider uppercase text-action-primary font-bold leading-none ${
        inheritSize
          ? 'text-[0.45em]'
          : lowerThird
            ? compact
              ? 'text-[6px]'
              : 'text-[2vw]'
            : compact
              ? 'text-[8px]'
              : 'text-[2.5vw]'
      }`}
    >
      {text}
    </span>
  )
}

function BodyText({
  text,
  compact,
  lowerThird,
  inheritSize
}: {
  text: string
  compact?: boolean
  lowerThird?: boolean
  inheritSize?: boolean
}): React.ReactElement {
  return (
    <span
      className={`font-semibold leading-normal whitespace-pre-line break-words ${
        inheritSize
          ? 'max-w-full'
          : lowerThird
            ? `mt-[1px] max-w-[90%] ${compact ? 'text-[9px]' : 'text-[4vw]'}`
            : `max-w-[95%] text-center ${compact ? 'text-[9px]' : 'text-[5vw]'}`
      }`}
      style={inheritSize ? { color: 'inherit' } : { color: '#ffffff' }}
    >
      {text}
    </span>
  )
}

function BlockColumn({
  block,
  compact,
  lowerThird,
  showReference,
  inheritSize
}: {
  block: ScriptureSlideBlock
  compact?: boolean
  lowerThird?: boolean
  showReference: boolean
  inheritSize?: boolean
}): React.ReactElement {
  return (
    <div className="flex flex-col items-center text-center gap-[2px]">
      {showReference ? (
        <ReferenceLine
          text={`${block.reference} (${block.label})`}
          compact={compact}
          lowerThird={lowerThird}
          inheritSize={inheritSize}
        />
      ) : null}
      <BodyText
        text={block.text}
        compact={compact}
        lowerThird={lowerThird}
        inheritSize={inheritSize}
      />
    </div>
  )
}

export function ScriptureSlideBody({
  primary,
  secondary,
  combinedReference,
  arrangement,
  compact = false,
  lowerThird = false,
  showReference = true,
  textStyle
}: ScriptureSlideBodyProps): React.ReactElement {
  // Region wrapper applies textStyle chrome (outline/shadow/…); inherit size/color here.
  const inheritSize = Boolean(textStyle)

  if (arrangement === 'reference-view' || combinedReference) {
    const ref = combinedReference ?? `${primary.reference} (${primary.label})`
    return (
      <div
        className={`flex flex-col items-center text-center w-full ${
          lowerThird ? 'justify-end' : 'justify-center gap-xs'
        }`}
      >
        {showReference ? (
          <ReferenceLine
            text={ref}
            compact={compact}
            lowerThird={lowerThird}
            inheritSize={inheritSize}
          />
        ) : null}
        <BodyText
          text={primary.text}
          compact={compact}
          lowerThird={lowerThird}
          inheritSize={inheritSize}
        />
      </div>
    )
  }

  if (arrangement === 'side-by-side' && secondary) {
    return (
      <div
        className={`flex w-full h-full ${lowerThird ? 'items-end' : 'items-center'} justify-center gap-sm`}
        data-testid="scripture-side-by-side"
      >
        <div className="flex-1 min-w-0">
          <BlockColumn
            block={primary}
            compact={compact}
            lowerThird={lowerThird}
            showReference={showReference}
            inheritSize={inheritSize}
          />
        </div>
        <div className="flex-1 min-w-0">
          <BlockColumn
            block={secondary}
            compact={compact}
            lowerThird={lowerThird}
            showReference={showReference}
            inheritSize={inheritSize}
          />
        </div>
      </div>
    )
  }

  if (secondary) {
    return (
      <div
        className={`flex flex-col w-full items-center text-center ${lowerThird ? 'gap-[2px]' : 'gap-sm'}`}
        data-testid="scripture-stacked"
      >
        <BlockColumn
          block={primary}
          compact={compact}
          lowerThird={lowerThird}
          showReference={showReference}
          inheritSize={inheritSize}
        />
        <BlockColumn
          block={secondary}
          compact={compact}
          lowerThird={lowerThird}
          showReference={showReference}
          inheritSize={inheritSize}
        />
      </div>
    )
  }

  return (
    <div
      className={`flex flex-col items-center text-center w-full ${
        lowerThird ? 'justify-end' : 'justify-center gap-xs'
      }`}
    >
      {showReference ? (
        <ReferenceLine
          text={`${primary.reference} (${primary.label})`}
          compact={compact}
          lowerThird={lowerThird}
          inheritSize={inheritSize}
        />
      ) : null}
      <BodyText
        text={primary.text}
        compact={compact}
        lowerThird={lowerThird}
        inheritSize={inheritSize}
      />
    </div>
  )
}
