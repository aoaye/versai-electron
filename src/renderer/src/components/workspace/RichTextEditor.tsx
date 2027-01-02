import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RichTextDocument, TextMark, TextStyle } from '@shared/slideDocuments'
import {
  applyMarkdownTypingShortcut,
  blockPlainText,
  deleteRange,
  documentPlainText,
  emptyDocument,
  insertDocument,
  insertParagraphBreak,
  insertText,
  marksAtPosition,
  normalizeRichText,
  pasteMarkdownOrPlain,
  selectionKeyFromRange,
  type DocumentPosition,
  type DocumentRange
} from '@shared/slideDocuments'
import { renderRichTextDocument } from '../../utils/renderRichTextDocument'

export interface RichTextEditorProps {
  autoFocus?: boolean
  value: RichTextDocument
  onChange: (next: RichTextDocument, meta: { selectionKey: string; range: DocumentRange }) => void
  onSelectionChange?: (range: DocumentRange) => void
  onBlur?: () => void
  className?: string
  placeholder?: string
  dir?: 'ltr' | 'rtl' | 'auto'
  disabled?: boolean
  /** When true, Escape notifies parent instead of only blurring. */
  onRequestExit?: () => void
  /** Collapsed-caret pending marks (Bold/Italic before typing). */
  pendingMarks?: TextMark[]
  onPendingMarksChange?: (marks: TextMark[]) => void
  /** Optional typography options so inline editing matches rendered slide output. */
  textStyle?: TextStyle
  referenceWidth?: number
  fontScale?: number
}

function defaultRange(): DocumentRange {
  return { start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 0, offset: 0 } }
}

function isCollapsed(range: DocumentRange): boolean {
  return range.start.blockIndex === range.end.blockIndex && range.start.offset === range.end.offset
}

function domPointToPosition(host: HTMLElement, container: Node, offset: number): DocumentPosition {
  const blocks = [...host.querySelectorAll('[data-rich-block]')]
  let blockEl: Element | null =
    container.nodeType === Node.ELEMENT_NODE ? (container as Element) : container.parentElement
  while (blockEl && blockEl !== host && !blockEl.hasAttribute('data-rich-block')) {
    blockEl = blockEl.parentElement
  }
  if (!blockEl || !blockEl.hasAttribute('data-rich-block')) {
    return { blockIndex: 0, offset: 0 }
  }
  const blockIndex = Math.max(0, blocks.indexOf(blockEl))
  const pre = globalThis.document.createRange()
  pre.selectNodeContents(blockEl)
  try {
    pre.setEnd(container, offset)
  } catch {
    return { blockIndex, offset: 0 }
  }
  return { blockIndex, offset: pre.toString().length }
}

function positionToDomPoint(
  host: HTMLElement,
  pos: DocumentPosition
): { node: Node; offset: number } | null {
  const blocks = host.querySelectorAll('[data-rich-block]')
  const blockEl = blocks[pos.blockIndex] as HTMLElement | undefined
  if (!blockEl) return null
  const walker = globalThis.document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT)
  let remaining = pos.offset
  let node = walker.nextNode() as Text | null
  let last: Text | null = null
  while (node) {
    last = node
    if (remaining <= node.data.length) {
      return { node, offset: remaining }
    }
    remaining -= node.data.length
    node = walker.nextNode() as Text | null
  }
  if (last) return { node: last, offset: last.data.length }
  return { node: blockEl, offset: 0 }
}

/**
 * Model-driven rich text editor. DOM selection/IME adapt to RichTextDocument;
 * contentEditable is presentation only — not the domain model.
 */
export function RichTextEditor({
  autoFocus,
  value,
  onChange,
  onSelectionChange,
  onBlur,
  className,
  placeholder,
  dir = 'auto',
  disabled = false,
  onRequestExit,
  pendingMarks,
  onPendingMarksChange,
  textStyle,
  referenceWidth,
  fontScale
}: RichTextEditorProps): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (autoFocus) hostRef.current?.focus()
  }, [autoFocus])
  const composingRef = useRef(false)
  const lastComposedTextRef = useRef<string | null>(null)
  const [range, setRange] = useState<DocumentRange>(defaultRange)
  const pendingMarksRef = useRef<TextMark[]>(pendingMarks ?? [])
  const docRef = useRef(value)
  const rangeRef = useRef(range)

  useEffect(() => {
    docRef.current = value
  }, [value])

  useEffect(() => {
    pendingMarksRef.current = pendingMarks ?? []
  }, [pendingMarks])

  useEffect(() => {
    rangeRef.current = range
  }, [range])

  const clearPendingMarks = useCallback((): void => {
    pendingMarksRef.current = []
    onPendingMarksChange?.([])
  }, [onPendingMarksChange])

  const emitChange = useCallback(
    (next: RichTextDocument, nextRange: DocumentRange) => {
      const normalized = normalizeRichText(next)
      setRange(nextRange)
      rangeRef.current = nextRange
      onSelectionChange?.(nextRange)
      onChange(normalized, {
        selectionKey: selectionKeyFromRange(nextRange),
        range: nextRange
      })
    },
    [onChange, onSelectionChange]
  )

  const readDomRange = useCallback((): DocumentRange => {
    const host = hostRef.current
    const sel = window.getSelection()
    if (!host || !sel || sel.rangeCount === 0) return rangeRef.current
    try {
      const domRange = sel.getRangeAt(0)
      return {
        start: domPointToPosition(host, domRange.startContainer, domRange.startOffset),
        end: domPointToPosition(host, domRange.endContainer, domRange.endOffset)
      }
    } catch {
      return rangeRef.current
    }
  }, [])

  const writeDomRange = useCallback((docRange: DocumentRange): void => {
    const host = hostRef.current
    if (!host) return
    const start = positionToDomPoint(host, docRange.start)
    const end = positionToDomPoint(host, docRange.end)
    if (!start || !end) return
    const sel = window.getSelection()
    if (!sel) return
    try {
      const domRange = globalThis.document.createRange()
      domRange.setStart(start.node, start.offset)
      domRange.setEnd(end.node, end.offset)
      sel.removeAllRanges()
      sel.addRange(domRange)
    } catch {
      // Ignore invalid restore targets during transitional renders.
    }
  }, [])

  // After model-driven re-render, restore caret from DocumentRange so it does not drift.
  useLayoutEffect(() => {
    if (composingRef.current || disabled) return
    const host = hostRef.current
    if (!host) return
    if (
      globalThis.document.activeElement !== host &&
      !host.contains(globalThis.document.activeElement)
    ) {
      return
    }
    writeDomRange(rangeRef.current)
  }, [value, disabled, writeDomRange])

  const syncSelection = useCallback(() => {
    if (composingRef.current) return
    const next = readDomRange()
    setRange(next)
    rangeRef.current = next
    onSelectionChange?.(next)
  }, [onSelectionChange, readDomRange])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const onSel = (): void => {
      if (
        !host.contains(globalThis.document.activeElement) &&
        globalThis.document.activeElement !== host
      ) {
        return
      }
      syncSelection()
    }
    globalThis.document.addEventListener('selectionchange', onSel)
    return () => globalThis.document.removeEventListener('selectionchange', onSel)
  }, [syncSelection])

  const commitInsert = useCallback(
    (current: RichTextDocument, currentRange: DocumentRange, text: string): void => {
      const marks =
        pendingMarksRef.current.length > 0
          ? pendingMarksRef.current
          : marksAtPosition(current, currentRange.start)
      let result = insertText(current, currentRange, text, marks)
      clearPendingMarks()

      const block = result.document.blocks[result.caret.blockIndex]
      if (block) {
        const plainBefore = blockPlainText(block).slice(0, result.caret.offset)
        const shortcut = applyMarkdownTypingShortcut(plainBefore)
        if (shortcut) {
          const startOffset = result.caret.offset - shortcut.consumed
          if (startOffset >= 0) {
            const removed = deleteRange(result.document, {
              start: { blockIndex: result.caret.blockIndex, offset: startOffset },
              end: result.caret
            })
            result = insertDocument(
              removed.document,
              { start: removed.caret, end: removed.caret },
              shortcut.document
            )
          }
        }
      }

      emitChange(result.document, { start: result.caret, end: result.caret })
    },
    [clearPendingMarks, emitChange]
  )

  const handleBeforeInput = useCallback(
    (native: InputEvent): void => {
      if (disabled || composingRef.current) return
      const inputType = native.inputType
      const current = docRef.current.blocks.length > 0 ? docRef.current : emptyDocument()
      const currentRange = readDomRange()

      if (inputType === 'insertParagraph' || inputType === 'insertLineBreak') {
        native.preventDefault()
        const result = insertParagraphBreak(current, currentRange)
        emitChange(result.document, { start: result.caret, end: result.caret })
        return
      }

      if (inputType === 'insertText' || inputType === 'insertReplacementText') {
        native.preventDefault()
        const text = native.data ?? ''
        if (!text) return
        // Guard compositionEnd vs subsequent insertText so composed text is not inserted twice.
        if (lastComposedTextRef.current !== null) {
          const composed = lastComposedTextRef.current
          lastComposedTextRef.current = null
          if (text === composed || composed.endsWith(text) || text.endsWith(composed)) {
            return
          }
        }
        commitInsert(current, currentRange, text)
        return
      }

      if (inputType === 'insertFromPaste') {
        native.preventDefault()
        return
      }

      if (
        inputType === 'deleteContentBackward' ||
        inputType === 'deleteContentForward' ||
        inputType === 'deleteByCut'
      ) {
        native.preventDefault()
        let target = currentRange
        if (isCollapsed(target)) {
          if (inputType === 'deleteContentBackward') {
            if (target.start.offset === 0 && target.start.blockIndex > 0) {
              const prev = current.blocks[target.start.blockIndex - 1]!
              const offset = prev.spans.map((s) => s.text).join('').length
              target = {
                start: { blockIndex: target.start.blockIndex - 1, offset },
                end: target.start
              }
            } else if (target.start.offset > 0) {
              target = {
                start: { ...target.start, offset: target.start.offset - 1 },
                end: target.start
              }
            } else {
              return
            }
          } else {
            const block = current.blocks[target.start.blockIndex]
            const len = block ? block.spans.map((s) => s.text).join('').length : 0
            if (target.start.offset < len) {
              target = {
                start: target.start,
                end: { ...target.start, offset: target.start.offset + 1 }
              }
            } else if (target.start.blockIndex < current.blocks.length - 1) {
              target = {
                start: target.start,
                end: { blockIndex: target.start.blockIndex + 1, offset: 0 }
              }
            } else {
              return
            }
          }
        }
        const result = deleteRange(current, target)
        emitChange(result.document, { start: result.caret, end: result.caret })
      }
    },
    [commitInsert, disabled, emitChange, readDomRange]
  )

  // Attach native DOM beforeinput listener directly — React's synthetic onBeforeInput
  // wraps TextEvent in Chromium and omits InputEvent.inputType.
  const beforeInputRef = useRef(handleBeforeInput)
  useEffect(() => {
    beforeInputRef.current = handleBeforeInput
  }, [handleBeforeInput])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const listener = (event: Event): void => {
      beforeInputRef.current(event as InputEvent)
    }
    host.addEventListener('beforeinput', listener)
    return () => host.removeEventListener('beforeinput', listener)
  }, [])

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>): void => {
    event.preventDefault()
    if (disabled) return
    const text = event.clipboardData.getData('text/plain')
    const imported = pasteMarkdownOrPlain(text)
    const current = docRef.current.blocks.length > 0 ? docRef.current : emptyDocument()
    const currentRange = readDomRange()
    const result = insertDocument(current, currentRange, imported)
    clearPendingMarks()
    emitChange(result.document, { start: result.caret, end: result.caret })
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onRequestExit?.()
      hostRef.current?.blur()
    }
  }

  const plain = documentPlainText(value)
  const showPlaceholder = plain.length === 0

  return (
    <div className="relative w-full">
      <div
        ref={hostRef}
        role="textbox"
        aria-multiline="true"
        aria-placeholder={placeholder}
        contentEditable={!disabled}
        suppressContentEditableWarning
        dir={dir}
        data-testid="rich-text-editor"
        className={className}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        onCompositionStart={() => {
          composingRef.current = true
          lastComposedTextRef.current = null
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false
          const text = event.data
          if (!text || disabled) return
          lastComposedTextRef.current = text
          const current = docRef.current.blocks.length > 0 ? docRef.current : emptyDocument()
          const currentRange = readDomRange()
          commitInsert(current, currentRange, text)
        }}
        onBlur={() => {
          onBlur?.()
        }}
        onMouseUp={syncSelection}
        onKeyUp={syncSelection}
      >
        {renderRichTextDocument(value.blocks.length > 0 ? value : emptyDocument(), {
          textStyle,
          referenceWidth,
          fontScale
        })}
      </div>
      {showPlaceholder && placeholder ? (
        <div className="pointer-events-none absolute inset-0 p-sm text-xs text-text-secondary/60">
          {placeholder}
        </div>
      ) : null}
    </div>
  )
}
