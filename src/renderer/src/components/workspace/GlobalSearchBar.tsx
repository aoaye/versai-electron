import React, { useCallback, useEffect, useRef, useState } from 'react'
import { MagnifyingGlass, Spinner } from '@phosphor-icons/react'
import { Button, FLOATING_SURFACE_CLASSES, SearchInput } from '../ui'
import {
  GlobalSearchResult,
  GlobalSearchResultType,
  globalSearchTypeLabel
} from '../../search/globalSearch'
import { SearchResultAction, searchActionFromEnterKey } from '../../search/insertServiceItem'

export interface GlobalSearchBarProps {
  inputRef?: React.RefObject<HTMLInputElement | null>
  query: string
  onQueryChange: (query: string) => void
  placeholder?: string
  /** Debounced search — return typed results */
  onSearch: (query: string) => Promise<GlobalSearchResult[]>
  /** Default / click = preview */
  onSelectResult: (result: GlobalSearchResult) => void
  /** Palette-scoped Enter chords (VRS-060) */
  onResultAction?: (result: GlobalSearchResult, action: SearchResultAction) => void
  onFocusChange?: (focused: boolean) => void
  debounceMs?: number
  /** Icon button that focuses the existing field (workspace header density). */
  collapsed?: boolean
}

const TYPE_PILL_CLASS: Record<GlobalSearchResultType, string> = {
  song: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  media: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  slideDeck: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  agenda: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
  agendaSlide: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/20',
  recent: 'bg-zinc-500/10 text-zinc-400 border-zinc-500/20',
  action: 'bg-amber-500/10 text-amber-400 border-amber-500/20'
}

export const GlobalSearchBar: React.FC<GlobalSearchBarProps> = ({
  inputRef: externalRef,
  query,
  onQueryChange,
  placeholder = 'Search workspace…',
  onSearch,
  onSelectResult,
  onResultAction,
  onFocusChange,
  debounceMs = 180,
  collapsed = false
}) => {
  const internalRef = useRef<HTMLInputElement>(null)
  const inputRef = externalRef || internalRef

  const [focused, setFocused] = useState(false)
  const [response, setResponse] = useState<{
    query: string
    items: GlobalSearchResult[]
    error?: string
  } | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const trimmed = query.trim()
  const current = trimmed && response?.query === query ? response : null
  const loading = Boolean(trimmed && !current)
  const error = current?.error
  const results = current?.items ?? []

  useEffect(() => {
    if (!trimmed) return
    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const items = await onSearch(query)
          if (cancelled) return
          setResponse({ query, items })
          setActiveIndex(0)
        } catch (e) {
          if (!cancelled)
            setResponse({
              query,
              items: [],
              error: e instanceof Error ? e.message : 'Search failed'
            })
        }
      })()
    }, debounceMs)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, trimmed, onSearch, debounceMs])

  const setFocusedState = (next: boolean): void => {
    setFocused(next)
    onFocusChange?.(next)
  }

  const dismissAndBlur = useCallback((): void => {
    onQueryChange('')
    setResponse(null)
    setFocusedState(false)
    inputRef.current?.blur()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- blur/focus side effects
  }, [onQueryChange, inputRef])

  const runAction = useCallback(
    (result: GlobalSearchResult, action: SearchResultAction) => {
      if (onResultAction) onResultAction(result, action)
      else onSelectResult(result)
      dismissAndBlur()
    },
    [onResultAction, onSelectResult, dismissAndBlur]
  )

  const openResult = useCallback(
    (result: GlobalSearchResult) => {
      runAction(result, 'preview')
    },
    [runAction]
  )

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      dismissAndBlur()
      return
    }

    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
    }
    if (!results.length) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const target = results[activeIndex]
      if (target) runAction(target, searchActionFromEnterKey(e))
    }
  }

  const showPopover = focused
  const showCollapsedTrigger = collapsed && !focused && !trimmed

  return (
    <div className={`relative ${showCollapsedTrigger ? 'w-7' : 'w-[280px]'}`}>
      {showCollapsedTrigger ? (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          title="Search (Ctrl+F / Ctrl+K)"
          aria-label="Search"
          onClick={() => {
            setFocusedState(true)
            requestAnimationFrame(() => inputRef.current?.focus())
          }}
          className="h-6 w-6 p-0 flex items-center justify-center rounded-md text-text-secondary hover:text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
        >
          <MagnifyingGlass size={13} weight="bold" />
        </Button>
      ) : null}
      <div className={showCollapsedTrigger ? 'sr-only' : 'relative w-full'}>
        <SearchInput
          ref={inputRef}
          inputSize="xs"
          tabIndex={showCollapsedTrigger ? -1 : undefined}
          shortcut="Ctrl+K"
          placeholder={placeholder}
          aria-label="Search workspace"
          value={query}
          onChange={(value) => {
            setResponse(null)
            onQueryChange(value)
          }}
          onClear={() => setResponse(null)}
          onFocus={() => setFocusedState(true)}
          onBlur={() => {
            setTimeout(() => setFocusedState(false), 180)
          }}
          onKeyDown={handleKeyDown}
          aria-autocomplete="list"
          aria-expanded={showPopover}
        />
      </div>

      {showPopover && (
        <div
          className={`absolute top-[30px] left-0 right-0 ${FLOATING_SURFACE_CLASSES} p-2xs z-50 max-h-[300px] overflow-y-auto flex flex-col gap-3xs`}
        >
          {!trimmed && !loading && !error && (
            <div className="flex flex-wrap items-center gap-2xs px-2xs py-xs text-2xs text-text-muted">
              <span className="font-medium text-text-secondary">Filters:</span>
              {(['song:', 'media:', 'slide:', 'agenda:'] as const).map((prefix) => (
                <Button
                  key={prefix}
                  type="button"
                  variant="ghost"
                  size="xs"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    onQueryChange(`${prefix} `)
                    inputRef.current?.focus()
                  }}
                  className="h-5 px-1.5 rounded border border-border-subtle bg-background-secondary/70 font-mono text-2xs text-text-secondary hover:text-text-primary"
                >
                  {prefix}
                </Button>
              ))}
            </div>
          )}
          {loading && (
            <div className="flex items-center gap-xs px-2xs py-xs text-[9px] text-text-muted">
              <Spinner size={12} className="animate-spin" />
              Searching…
            </div>
          )}
          {error && <div className="px-2xs py-xs text-[9px] text-status-danger">{error}</div>}
          {!loading && !error && trimmed && results.length === 0 && (
            <div className="px-2xs py-xs text-[9px] text-text-muted italic">No results</div>
          )}
          {results.map((result, index) => (
            <div
              key={result.id}
              onMouseDown={(e) => {
                e.preventDefault()
                if (e.button === 0) openResult(result)
              }}
              onMouseEnter={() => setActiveIndex(index)}
              className={`flex flex-col p-2xs rounded-sm cursor-pointer transition-all text-[9px] select-none text-left ${
                index === activeIndex
                  ? 'bg-background-secondary'
                  : 'hover:bg-background-secondary/70'
              }`}
            >
              <div className="flex justify-between items-center gap-xs">
                <span className="font-semibold text-text-primary truncate">{result.title}</span>
                <span
                  className={`px-2xs py-[1px] rounded-pill text-[7px] font-bold select-none border shrink-0 ${TYPE_PILL_CLASS[result.type]}`}
                >
                  {globalSearchTypeLabel(result.type)}
                </span>
              </div>
              <p className="text-[8px] text-text-muted truncate mt-[2px] font-mono">
                {result.subtitle}
              </p>
            </div>
          ))}
          {!loading && results.length > 0 && (
            <div className="px-2xs pt-2xs mt-3xs border-t border-border-subtle text-[10px] text-text-secondary font-mono leading-relaxed">
              Enter preview · ⇧Enter live · ⌃Enter add · ⌥Enter edit
            </div>
          )}
        </div>
      )}
    </div>
  )
}
