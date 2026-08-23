import React from 'react'
import { ArrowsLeftRight } from '@phosphor-icons/react'
import { Button } from '../ui'
import { useTranslationSelection } from '../../hooks/useTranslationSelection'

export function TranslationPicker(): React.ReactElement | null {
  const {
    installed,
    primaryTranslationId,
    secondaryTranslationId,
    isDualActive,
    setPrimary,
    setSecondary,
    swap
  } = useTranslationSelection()

  if (installed.length === 0) return null

  const showSecondary = installed.length > 1

  return (
    <div className="flex flex-col gap-2xs shrink-0">
      <div className="flex items-center gap-2xs overflow-x-auto pb-2xs">
        {installed.map((bible) => {
          const isPrimary = bible.id === primaryTranslationId
          const isSecondary = bible.id === secondaryTranslationId
          return (
            <Button
              key={bible.id}
              type="button"
              variant={isPrimary ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => void setPrimary(bible.id)}
              className={`h-7 min-w-0 px-sm text-[10px] font-bold shrink-0 ${
                isSecondary ? 'ring-1 ring-accent/60' : ''
              }`}
            >
              {bible.id}
            </Button>
          )
        })}
        {showSecondary && isDualActive ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void swap()}
            className="h-7 px-xs shrink-0"
            aria-label="Swap primary and secondary translations"
          >
            <ArrowsLeftRight size={14} />
          </Button>
        ) : null}
      </div>
      {showSecondary ? (
        <div className="flex items-center gap-2xs overflow-x-auto">
          <span className="text-[9px] text-text-muted uppercase tracking-wide shrink-0">
            Secondary
          </span>
          <Button
            type="button"
            variant={secondaryTranslationId ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => void setSecondary(null)}
            className="h-6 px-xs text-[9px] shrink-0"
          >
            None
          </Button>
          {installed
            .filter((bible) => bible.id !== primaryTranslationId)
            .map((bible) => (
              <Button
                key={`secondary-${bible.id}`}
                type="button"
                variant={secondaryTranslationId === bible.id ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => void setSecondary(bible.id)}
                className="h-6 px-xs text-[9px] shrink-0"
              >
                {bible.id}
              </Button>
            ))}
        </div>
      ) : null}
      {primaryTranslationId ? (
        <span className="text-[10px] text-text-muted truncate">
          {installed.find((bible) => bible.id === primaryTranslationId)?.name ||
            primaryTranslationId}
        </span>
      ) : null}
    </div>
  )
}
