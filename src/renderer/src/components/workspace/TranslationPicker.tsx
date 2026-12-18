import React from 'react'
import { ArrowsLeftRight } from '@phosphor-icons/react'
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui'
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
    <div data-testid="translation-picker" className="flex items-center gap-2xs shrink-0 min-w-0">
      <div className="flex items-center gap-2xs min-w-0 overflow-x-auto">
        {installed.map((bible) => {
          const isPrimary = bible.id === primaryTranslationId
          const isSecondary = bible.id === secondaryTranslationId
          return (
            <Button
              key={bible.id}
              type="button"
              variant="ghost"
              aria-pressed={isPrimary}
              size="sm"
              title={bible.name || bible.id}
              onClick={() => void setPrimary(bible.id)}
              className={`h-6 min-w-0 px-xs text-[11px] font-semibold shrink-0 ${
                isPrimary
                  ? 'bg-action-primary/10 text-action-primary'
                  : isSecondary
                    ? 'underline underline-offset-2'
                    : 'text-text-secondary'
              }`}
            >
              {bible.id}
            </Button>
          )
        })}
      </div>
      {showSecondary ? (
        <div className="flex items-center gap-2xs ml-auto shrink-0">
          <Select
            value={secondaryTranslationId ?? '__none__'}
            onValueChange={(value) => void setSecondary(value === '__none__' ? null : value)}
          >
            <SelectTrigger
              aria-label="Secondary translation"
              data-testid="secondary-translation-select"
              className="h-6 w-auto min-w-[76px] max-w-[105px] px-xs text-[11px] bg-background border-border-subtle"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">2nd: None</SelectItem>
              {installed
                .filter((bible) => bible.id !== primaryTranslationId)
                .map((bible) => (
                  <SelectItem key={`secondary-${bible.id}`} value={bible.id}>
                    2nd: {bible.id}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          {isDualActive ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void swap()}
              className="h-6 w-6 p-0 shrink-0"
              aria-label="Swap primary and secondary translations"
              title="Swap primary and secondary translations"
            >
              <ArrowsLeftRight size={12} />
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
