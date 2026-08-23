import React from 'react'
import type { ScriptureSlideBlock } from '../../../../shared/types'

export interface ScriptureSlideBodyProps {
  primary: ScriptureSlideBlock
  secondary?: ScriptureSlideBlock
  combinedReference?: string
  arrangement: 'stacked' | 'side-by-side' | 'reference-view'
  compact?: boolean
  lowerThird?: boolean
}

function ReferenceLine({
  text,
  compact,
  lowerThird
}: {
  text: string
  compact?: boolean
  lowerThird?: boolean
}): React.ReactElement {
  return (
    <span
      className={`tracking-wider uppercase text-action-primary font-bold leading-none ${
        lowerThird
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
  lowerThird
}: {
  text: string
  compact?: boolean
  lowerThird?: boolean
}): React.ReactElement {
  return (
    <span
      className={`text-white font-semibold leading-normal whitespace-pre-line break-words ${
        lowerThird
          ? `mt-[1px] max-w-[90%] ${compact ? 'text-[9px]' : 'text-[4vw]'}`
          : `max-w-[95%] text-center ${compact ? 'text-[9px]' : 'text-[5vw]'}`
      }`}
    >
      {text}
    </span>
  )
}

function BlockColumn({
  block,
  compact,
  lowerThird
}: {
  block: ScriptureSlideBlock
  compact?: boolean
  lowerThird?: boolean
}): React.ReactElement {
  return (
    <div
      className={`flex flex-col ${lowerThird ? 'items-center text-center' : 'items-center text-center'} gap-[2px]`}
    >
      <ReferenceLine
        text={`${block.reference} (${block.label})`}
        compact={compact}
        lowerThird={lowerThird}
      />
      <BodyText text={block.text} compact={compact} lowerThird={lowerThird} />
    </div>
  )
}

export function ScriptureSlideBody({
  primary,
  secondary,
  combinedReference,
  arrangement,
  compact = false,
  lowerThird = false
}: ScriptureSlideBodyProps): React.ReactElement {
  if (arrangement === 'reference-view' || combinedReference) {
    const ref = combinedReference ?? `${primary.reference} (${primary.label})`
    if (lowerThird) {
      return (
        <div className="flex flex-col items-center justify-end text-center">
          <ReferenceLine text={ref} compact={compact} lowerThird />
          <BodyText text={primary.text} compact={compact} lowerThird />
        </div>
      )
    }
    return (
      <div className="flex flex-col items-center justify-center text-center gap-xs w-full">
        <ReferenceLine text={ref} compact={compact} />
        <BodyText text={primary.text} compact={compact} />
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
          <BlockColumn block={primary} compact={compact} lowerThird={lowerThird} />
        </div>
        <div className="flex-1 min-w-0">
          <BlockColumn block={secondary} compact={compact} lowerThird={lowerThird} />
        </div>
      </div>
    )
  }

  if (secondary) {
    return (
      <div
        className={`flex flex-col w-full ${lowerThird ? 'items-center text-center gap-[2px]' : 'items-center text-center gap-sm'}`}
        data-testid="scripture-stacked"
      >
        <BlockColumn block={primary} compact={compact} lowerThird={lowerThird} />
        <BlockColumn block={secondary} compact={compact} lowerThird={lowerThird} />
      </div>
    )
  }

  if (lowerThird) {
    return (
      <div className="flex flex-col items-center justify-end text-center">
        <ReferenceLine
          text={`${primary.reference} (${primary.label})`}
          compact={compact}
          lowerThird
        />
        <BodyText text={primary.text} compact={compact} lowerThird />
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center justify-center text-center gap-xs w-full">
      <ReferenceLine text={`${primary.reference} (${primary.label})`} compact={compact} />
      <BodyText text={primary.text} compact={compact} />
    </div>
  )
}
