import { flushSync } from 'react-dom'
import { useRecoveryDraft } from '../../documents/useRecoveryDraft'
import { useEditorSave } from '../../hooks/useEditorSave'
import { useContext } from 'react'
import { EditorActionsContext } from '../../workspace/EditorActionsContext'
import { useStudio, copyStudio, exportStudio } from '../../studio'
import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  forwardRef,
  useImperativeHandle
} from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent
} from '@dnd-kit/core'
import { SortableContext, useSortable, rectSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Plus,
  Trash,
  Copy,
  ArrowUp,
  ArrowDown,
  FloppyDisk,
  X,
  Image,
  TextT,
  Swatches,
  PaintBrush,
  Square
} from '@phosphor-icons/react'
import { SlideInfo, ProjectSlide } from '../../../../shared/types'
import { classifyMediaPath } from '../../../../shared/mediaPath'
import { dropInsertBeforeIndex } from '../../../../shared/orderedSelection'
import {
  buildBringToFrontCommand,
  buildBulkDuplicateSlides,
  buildBulkRemoveSlides,
  buildBulkReorderSlides,
  buildGroupElementsCommand,
  buildGroupTransformCommand,
  buildRemoveUnlockedElementsCommand,
  buildRenameElementCommand,
  buildSendToBackCommand,
  buildSetHiddenCommand,
  buildSetLockedCommand,
  buildUngroupElementsCommand,
  cloneElementsForDuplicate,
  collectGroupMemberIds,
  isOperatorGroupId,
  createImageElement,
  createPasteCommand,
  createShapeElement,
  DECK_CLIPBOARD_VERSION,
  documentFromPlainText,
  imageClipboardPayload,
  measureAuthoredOverflowFromGeometry,
  parseDeckClipboard,
  projectNativeDeckForPresentation,
  relinkAsset,
  serializeDeckClipboard,
  serializeNativeDeckEnvelope,
  shouldConsumeElementDeleteKey,
  stableUuid,
  syncEditorSlidesIntoDocument,
  withEditorSlideDefaults,
  type BoxStyle,
  type DeckCommand,
  type DocumentRange,
  type NativeElement,
  type NativeRichTextElement,
  type RichTextDocument,
  type TextMark,
  type TextStyle,
  BUILTIN_BACKGROUND_COLOR_STYLES,
  BUILTIN_TEXT_COLOR_STYLES,
  resolveElementStyles,
  resolveNamedStyle,
  type LayoutApplyMode,
  type NativeSlideLayout
} from '../../../../shared/slideDocuments'
import { useToast } from '../ui/Toast'
import {
  Button,
  Dropdown,
  Modal,
  Checkbox,
  SegmentedControl,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../ui'
import { duplicateSlide, moveSlide } from '../../utils/slideListOps'
import { parseSlideDeckContent } from '../../utils/parseSlideDeckContent'
import { useDeckEditorHistory } from '../../hooks/useDeckEditorHistory'
import { useOrderedSelection } from '../../hooks/useOrderedSelection'
import { isTextEntryTarget, useKeyboardScope, type KeyboardScopeHandlers } from '../../keyboard'
import { TransformInspector } from '../designCanvas/TransformInspector'
import { DesignCanvas } from '../designCanvas'
import type { useCanvasElementSelection } from '../designCanvas'
import type { Transform } from '../../../../shared/slideDocuments'
import { RichTextEditor } from './RichTextEditor'
import { TextFormatToolbar } from './TextFormatToolbar'
import { TextBoxInspector } from './TextBoxInspector'
import { LayoutApplyDialog } from './LayoutApplyDialog'
import { SlideStageContent } from './SlideStageContent'
import { getPresentationFontClass } from '../../utils/outputBranding'
import { DesignResourcesPanel } from './DesignResourcesPanel'
import { ShapeMediaInspector } from './ShapeMediaInspector'
import { LayersPanel } from './LayersPanel'

export interface SlideDeckEditorRef {
  save: () => Promise<boolean>
  undo: () => boolean
  redo: () => boolean
  isDirty: () => boolean
  getCommandState: () => { canSave: boolean; canUndo: boolean; canRedo: boolean }
}

export interface SlideDeckEditorProps {
  sessionId?: string
  recovered?: boolean
  deck: SlideInfo
  onSave: (deckId: string, title: string, content: string) => Promise<void>
  onClose: () => void
  onDirtyChange?: (dirty: boolean) => void
}

const BG_PRESETS = BUILTIN_BACKGROUND_COLOR_STYLES.filter(
  (style): style is Extract<typeof style, { kind: 'color' }> => style.kind === 'color'
).map((style) => ({ id: style.id, name: style.name, value: style.color }))

const TEXT_COLOR_PRESETS = BUILTIN_TEXT_COLOR_STYLES.filter(
  (style): style is Extract<typeof style, { kind: 'color' }> => style.kind === 'color'
).map((style) => ({ id: style.id, name: style.name, value: style.color }))

/** Diff resolved next style against named base → property-level overrides. */
function styleOverridesFromBase<T extends object>(base: T, next: T): Partial<T> {
  const overrides: Partial<T> = {}
  for (const key of Object.keys(next) as Array<keyof T>) {
    if (next[key] !== base[key]) {
      overrides[key] = next[key]
    }
  }
  return overrides
}

interface SortableSlideCardProps {
  slide: ProjectSlide
  index: number
  total: number
  isSelected: boolean
  isCursor: boolean
  showInsertBefore: boolean
  showInsertAfter: boolean
  isDragActive: boolean
  onSelect: (event: React.MouseEvent) => void
  onMove: (direction: 'up' | 'down', event: React.MouseEvent) => void
  onDuplicate: (event: React.MouseEvent) => void
  onDelete: (event: React.MouseEvent) => void
}

const SortableSlideCard: React.FC<SortableSlideCardProps> = ({
  slide,
  index,
  total,
  isSelected,
  isCursor,
  showInsertBefore,
  showInsertAfter,
  isDragActive,
  onSelect,
  onMove,
  onDuplicate,
  onDelete
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: slide.id
  })
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging || (isDragActive && isSelected) ? 0.45 : 1
  }

  return (
    <div className="relative">
      {showInsertBefore && (
        <div
          className="absolute -top-[5px] left-0 right-0 h-0.5 rounded bg-action-primary z-10 pointer-events-none"
          aria-hidden
        />
      )}
      {showInsertAfter && (
        <div
          className="absolute -bottom-[5px] left-0 right-0 h-0.5 rounded bg-action-primary z-10 pointer-events-none"
          aria-hidden
        />
      )}
      <div
        ref={setNodeRef}
        style={style}
        aria-selected={isSelected}
        aria-current={isCursor ? 'true' : undefined}
        onClick={onSelect}
        {...attributes}
        {...listeners}
        role="option"
        className={`w-full aspect-video border rounded p-xs flex flex-col justify-between cursor-grab active:cursor-grabbing transition-all relative select-none group/card ${
          isSelected
            ? 'border-action-primary bg-background shadow-sm ring-1 ring-action-primary/30'
            : 'border-border-subtle bg-background/50 hover:bg-background hover:border-border'
        } ${isCursor && isSelected ? 'ring-2 ring-action-primary/50' : ''}`}
      >
        <div className="flex-1 w-full aspect-video relative overflow-hidden rounded-sm bg-black pointer-events-none">
          <SlideStageContent slide={slide} fontClass={getPresentationFontClass('sans')} compact />
        </div>
        <div className="flex justify-between items-center text-[11px] text-text-muted font-mono pt-2xs border-t border-border-subtle/40">
          <span>Slide {index + 1}</span>
          <div
            className="flex gap-2xs opacity-80 group-hover/card:opacity-100 group-focus-within/card:opacity-100 transition-opacity"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(e) => onMove('up', e)}
              disabled={index === 0}
              className="h-auto min-h-0 [&_svg]:size-[unset] p-[1px] hover:text-text-primary disabled:opacity-30 border-0 bg-transparent cursor-pointer"
              title="Move Up"
            >
              <ArrowUp size={8} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(e) => onMove('down', e)}
              disabled={index === total - 1}
              className="h-auto min-h-0 [&_svg]:size-[unset] p-[1px] hover:text-text-primary disabled:opacity-30 border-0 bg-transparent cursor-pointer"
              title="Move Down"
            >
              <ArrowDown size={8} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onDuplicate}
              className="h-auto min-h-0 [&_svg]:size-[unset] p-[1px] hover:text-action-primary border-0 bg-transparent cursor-pointer"
              title="Duplicate"
            >
              <Copy size={8} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onDelete}
              className="h-auto min-h-0 [&_svg]:size-[unset] p-[1px] hover:text-status-danger border-0 bg-transparent cursor-pointer"
              title="Delete"
            >
              <Trash size={8} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export const SlideDeckEditor = forwardRef<SlideDeckEditorRef, SlideDeckEditorProps>(
  ({ deck, sessionId, recovered = false, onSave, onClose, onDirtyChange }, ref) => {
    const { toast } = useToast()

    const [sidebar, setSidebar] = useState('slides')
    const editorActions = useContext(EditorActionsContext)
    const [styles, setStyles] = useState(false)
    const [editing, setEditing] = useState<string | null>(null)
    const [pane, setPane] = useState('design')
    const [initialDeck] = useState(() =>
      parseSlideDeckContent(deck.content, {
        emptyFallback: { id: `slide-${Date.now()}-1`, text: 'Slide 1 Content' }
      })
    )
    const [initialDocument] = useState(() =>
      syncEditorSlidesIntoDocument(
        withEditorSlideDefaults(initialDeck.slides),
        initialDeck.document
      )
    )
    const history = useDeckEditorHistory(initialDocument)
    const studio = useStudio()
    const launched = useRef<typeof history.document | null>(null)
    useEffect(
      () =>
        window.api?.studio?.onDeck((before, next) => {
          if (!launched.current || JSON.stringify(launched.current) !== JSON.stringify(before))
            return
          if (history.document !== launched.current) {
            toast('Local edits kept. Reopen Studio to sync again.', 'warning')
            launched.current = null
            return
          }
          launched.current = next
          history.dispatch({ type: 'replaceDeck', document: next })
        }),
      [history, toast]
    )
    const session = (): import('../../../../shared/studio').StudioSession => ({
      version: 1,
      deck: history.document,
      service: null
    })
    const [richTextRange, setRichTextRange] = useState<DocumentRange>({
      start: { blockIndex: 0, offset: 0 },
      end: { blockIndex: 0, offset: 0 }
    })
    const [pendingMarks, setPendingMarks] = useState<TextMark[]>([])
    const [canvasSelectedElementId, setCanvasSelectedElementId] = useState<string | null>(null)
    const [canvasSelectedIds, setCanvasSelectedIds] = useState<string[]>([])
    const [layersSelectionIds, setLayersSelectionIds] = useState<string[] | null>(null)
    const [layoutApplyOpen, setLayoutApplyOpen] = useState(false)
    const [layoutApplyTarget, setLayoutApplyTarget] = useState<NativeSlideLayout | null>(null)
    const [missingAssetPaths, setMissingAssetPaths] = useState<ReadonlySet<string>>(() => new Set())

    const markAssetMissing = useCallback((assetPath: string): void => {
      const trimmed = assetPath.trim()
      if (!trimmed) return
      setMissingAssetPaths((prev) => {
        if (prev.has(trimmed)) return prev
        const next = new Set(prev)
        next.add(trimmed)
        return next
      })
    }, [])

    const markAssetPresent = useCallback((assetPath: string): void => {
      const trimmed = assetPath.trim()
      if (!trimmed) return
      setMissingAssetPaths((prev) => {
        if (!prev.has(trimmed)) return prev
        const next = new Set(prev)
        next.delete(trimmed)
        return next
      })
    }, [])

    const assetExists = useCallback(
      (assetPath: string): boolean => {
        const trimmed = assetPath.trim()
        if (!trimmed) return false
        return !missingAssetPaths.has(trimmed)
      },
      [missingAssetPaths]
    )

    const idSeqRef = useRef(0)
    const mintEditorId = useCallback((prefix: string, detail = ''): string => {
      idSeqRef.current += 1
      return stableUuid(`deck-editor:${prefix}:${idSeqRef.current}:${detail}`)
    }, [])
    const slides = useMemo(
      () => withEditorSlideDefaults(projectNativeDeckForPresentation(history.document)),
      [history.document]
    )
    const orderedIds = useMemo(() => slides.map((slide) => slide.id), [slides])
    const selection = useOrderedSelection(initialDeck.slides[0]?.id || null)
    const elementSelectionRef = useRef<ReturnType<typeof useCanvasElementSelection> | null>(null)
    const gestureCancelRef = useRef<(() => void) | null>(null)
    const [title, setTitle] = useState(deck.title)
    const [savedTitle, setSavedTitle] = useState(deck.title)
    const [loop, setLoop] = useState<boolean>(initialDeck.loop)
    const [savedLoop, setSavedLoop] = useState(initialDeck.loop)
    const [activeDragId, setActiveDragId] = useState<string | null>(null)
    const [overDragId, setOverDragId] = useState<string | null>(null)
    const isDirty = recovered || history.isDirty || title !== savedTitle || loop !== savedLoop
    const draftDocument = history.document
    const serializeDraft = useCallback(
      () => ({
        kind: 'slide-deck' as const,
        title,
        payload: serializeNativeDeckEnvelope(draftDocument, loop)
      }),
      [title, draftDocument, loop]
    )
    useRecoveryDraft(sessionId, isDirty, serializeDraft)

    const { isSaving, saveOnce } = useEditorSave(isDirty, onDirtyChange)

    useEffect(() => {
      if (initialDeck.compatibility && !initialDeck.compatibility.ok) {
        toast(initialDeck.compatibility.message, 'danger')
      }
      // Only on mount for this deck open.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => {
      selection.reconcile(orderedIds)
      // Reconcile only when the slide id list changes (reorder/add/delete/open).
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orderedIds.join('\0')])

    const selectedSlideId = selection.primaryId ?? orderedIds[0] ?? ''

    const activeSlide = slides.find((slide) => slide.id === selectedSlideId)
    const activeNativeSlide = useMemo(
      () => history.document.slides.find((slide) => slide.id === selectedSlideId) ?? null,
      [history.document.slides, selectedSlideId]
    )

    // Probe media paths in main so missing assets show placeholders without CSP HEAD violations.
    useEffect(() => {
      if (!activeNativeSlide) return
      const seen = new Set<string>()
      const paths: string[] = []
      for (const element of activeNativeSlide.elements) {
        if (element.kind === 'image' || element.kind === 'video') {
          const primary = element.asset.path.trim()
          if (primary && !seen.has(primary)) {
            seen.add(primary)
            paths.push(primary)
          }
          if (element.kind === 'video' && element.poster) {
            const poster = element.poster.path.trim()
            if (poster && !seen.has(poster)) {
              seen.add(poster)
              paths.push(poster)
            }
          }
        }
      }
      if (paths.length === 0 || !window.api?.project?.checkFiles) return
      let cancelled = false
      void window.api.project
        .checkFiles(paths)
        .then((res) => {
          if (cancelled || !res.success || !Array.isArray(res.data)) return
          for (const check of res.data) {
            if (check.status === 'present' || check.status === 'verified') {
              markAssetPresent(check.file)
            } else {
              markAssetMissing(check.file)
            }
          }
        })
        .catch(() => {
          if (cancelled) return
          for (const assetPath of paths) {
            markAssetMissing(assetPath)
          }
        })
      return () => {
        cancelled = true
      }
    }, [activeNativeSlide, markAssetMissing, markAssetPresent])
    const primaryRichText = useMemo((): NativeRichTextElement | null => {
      if (!activeNativeSlide) return null
      const richTexts = activeNativeSlide.elements.filter(
        (element): element is NativeRichTextElement => element.kind === 'richText'
      )
      if (canvasSelectedElementId) {
        const selected = richTexts.find((element) => element.id === canvasSelectedElementId)
        if (selected) return selected
      }
      return richTexts[0] ?? null
    }, [activeNativeSlide, canvasSelectedElementId])
    const richTextResetKey = `${selectedSlideId}:${primaryRichText?.id ?? ''}`
    const [richTextResetState, setRichTextResetState] = useState(richTextResetKey)
    if (richTextResetState !== richTextResetKey) {
      setRichTextResetState(richTextResetKey)
      setRichTextRange({ start: { blockIndex: 0, offset: 0 }, end: { blockIndex: 0, offset: 0 } })
      setPendingMarks([])
    }

    const primaryRichDocument: RichTextDocument = useMemo(() => {
      if (primaryRichText) return primaryRichText.content
      if (activeSlide?.richText) return activeSlide.richText
      return documentFromPlainText(activeSlide?.text ?? '')
    }, [activeSlide, primaryRichText])
    const primaryResolvedStyles = useMemo(() => {
      if (!primaryRichText) return {}
      return resolveElementStyles(history.document, primaryRichText)
    }, [history.document, primaryRichText])
    const overflowStatus = useMemo(() => {
      if (!primaryRichText) return null
      const widthPx = Math.max(
        40,
        (primaryRichText.transform.w / 100) * history.document.referenceWidth
      )
      const heightPx = Math.max(
        24,
        (primaryRichText.transform.h / 100) * history.document.referenceHeight
      )
      return measureAuthoredOverflowFromGeometry(
        primaryRichText.content,
        primaryResolvedStyles.textStyle ?? primaryRichText.textStyle,
        primaryResolvedStyles.boxStyle ?? primaryRichText.boxStyle,
        widthPx,
        heightPx
      )
    }, [
      history.document.referenceHeight,
      history.document.referenceWidth,
      primaryRichText,
      primaryResolvedStyles
    ])
    const selectedCount = selection.selectedCount

    const commitElementTransforms = useCallback(
      (transforms: ReadonlyMap<string, Transform>): void => {
        if (!activeNativeSlide || transforms.size === 0) return
        const commands: DeckCommand[] = []
        const handledIds = new Set<string>()
        const handledGroups = new Set<string>()

        for (const [elementId, nextTransform] of transforms) {
          if (handledIds.has(elementId)) continue
          const element = activeNativeSlide.elements.find((candidate) => candidate.id === elementId)
          if (!element || element.locked) continue

          if (isOperatorGroupId(element.groupId)) {
            const groupId = element.groupId as string
            if (handledGroups.has(groupId)) continue
            handledGroups.add(groupId)
            const before = element.transform
            const dx = nextTransform.x - before.x
            const dy = nextTransform.y - before.y
            const dw = nextTransform.w - before.w
            const dh = nextTransform.h - before.h
            const dRotation = (nextTransform.rotation ?? 0) - (before.rotation ?? 0)
            const groupCommand = buildGroupTransformCommand(
              activeNativeSlide,
              groupId,
              (transform) => ({
                ...transform,
                x: transform.x + dx,
                y: transform.y + dy,
                w: Math.max(0.5, transform.w + dw),
                h: Math.max(0.5, transform.h + dh),
                ...(dRotation !== 0 || transform.rotation !== undefined
                  ? { rotation: (transform.rotation ?? 0) + dRotation }
                  : {})
              })
            )
            if (groupCommand) {
              commands.push(groupCommand)
              for (const memberId of collectGroupMemberIds(activeNativeSlide, groupId)) {
                handledIds.add(memberId)
              }
            }
            continue
          }

          commands.push({
            type: 'updateElement',
            slideId: activeNativeSlide.id,
            elementId,
            element: { ...element, transform: nextTransform }
          })
          handledIds.add(elementId)
        }

        if (commands.length === 0) return
        history.dispatch(commands.length === 1 ? commands[0]! : { type: 'compound', commands })
      },
      [activeNativeSlide, history]
    )

    const selectedCanvasElement = useMemo((): NativeElement | null => {
      if (!activeNativeSlide || !canvasSelectedElementId) return null
      return (
        activeNativeSlide.elements.find((element) => element.id === canvasSelectedElementId) ?? null
      )
    }, [activeNativeSlide, canvasSelectedElementId])

    const insertNativeElement = useCallback(
      (element: NativeElement): void => {
        if (!activeNativeSlide) return
        history.dispatch({
          type: 'insertElement',
          slideId: activeNativeSlide.id,
          element,
          index: activeNativeSlide.elements.length
        })
        setCanvasSelectedElementId(element.id)
        setCanvasSelectedIds([element.id])
        setLayersSelectionIds([element.id])
      },
      [activeNativeSlide, history]
    )

    const handleInsertShape = useCallback(
      (shapeType: 'rect' | 'ellipse' | 'line'): void => {
        if (!activeNativeSlide) return
        const id = mintEditorId('shape', shapeType)
        insertNativeElement(createShapeElement(activeNativeSlide, shapeType, id))
      },
      [activeNativeSlide, insertNativeElement, mintEditorId]
    )

    const handleInsertImage = useCallback(async (): Promise<void> => {
      if (!activeNativeSlide) return
      try {
        const selectRes = await window.api.fs.selectFile([
          { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] }
        ])
        if (!selectRes.success || !selectRes.data) return
        const path = selectRes.data
        markAssetPresent(path)
        const id = mintEditorId('image', path)
        insertNativeElement(createImageElement(activeNativeSlide, path, id))
      } catch {
        toast('Could not open image file', 'danger')
      }
    }, [activeNativeSlide, insertNativeElement, mintEditorId, toast, markAssetPresent])

    const handleRelinkAsset = useCallback(
      async (elementId: string): Promise<void> => {
        if (!activeNativeSlide) return
        const element = activeNativeSlide.elements.find((candidate) => candidate.id === elementId)
        if (!element || (element.kind !== 'image' && element.kind !== 'video')) return
        try {
          const filters =
            element.kind === 'image'
              ? [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] }]
              : [{ name: 'Videos', extensions: ['mp4', 'webm', 'mov', 'mkv'] }]
          const selectRes = await window.api.fs.selectFile(filters)
          if (!selectRes.success || !selectRes.data) return
          const path = selectRes.data
          const next = { ...element, asset: relinkAsset(element.asset, path) }
          markAssetPresent(path)
          history.dispatch({
            type: 'updateElement',
            slideId: activeNativeSlide.id,
            elementId,
            element: next
          })
        } catch {
          toast('Could not relink asset', 'danger')
        }
      },
      [activeNativeSlide, history, markAssetPresent, toast]
    )

    const dispatchElementCommand = useCallback(
      (command: DeckCommand | null): void => {
        if (!command) return
        history.dispatch(command)
      },
      [history]
    )

    const updatePrimaryRichText = useCallback(
      (
        patch: {
          content?: RichTextDocument
          textStyle?: TextStyle
          boxStyle?: BoxStyle
        },
        typingSelectionKey?: string,
        targetElementId?: string
      ): void => {
        if (!activeNativeSlide) return
        const target =
          targetElementId !== undefined
            ? activeNativeSlide.elements.find(
                (element): element is NativeRichTextElement =>
                  element.id === targetElementId && element.kind === 'richText'
              )
            : primaryRichText
        if (!target || target.locked) return
        const nextElement: NativeRichTextElement = {
          ...target,
          ...(patch.content ? { content: patch.content } : {}),
          ...(patch.textStyle !== undefined ? { textStyle: patch.textStyle } : {}),
          ...(patch.boxStyle !== undefined ? { boxStyle: patch.boxStyle } : {})
        }
        if (patch.content && patch.textStyle === undefined && activeSlide?.textColor) {
          nextElement.textStyle = {
            ...nextElement.textStyle,
            color: activeSlide.textColor
          }
        }
        history.dispatch(
          {
            type: 'updateElement',
            slideId: activeNativeSlide.id,
            elementId: target.id,
            element: nextElement
          },
          typingSelectionKey === undefined
            ? undefined
            : {
                typing: {
                  elementId: target.id,
                  selectionKey: typingSelectionKey
                }
              }
        )
      },
      [activeNativeSlide, activeSlide, history, primaryRichText]
    )
    const sensors = useSensors(
      useSensor(PointerSensor, {
        activationConstraint: { distance: 6 }
      })
    )

    const updateActiveSlide = useCallback(
      (fields: Partial<Omit<ProjectSlide, 'id'>>, typingSelectionKey?: string): void => {
        if (!activeSlide) return
        const projected = slides.map((slide) =>
          slide.id === activeSlide.id ? { ...slide, ...fields } : slide
        )
        const nextDocument = syncEditorSlidesIntoDocument(projected, history.document)
        const nextSlide = nextDocument.slides.find((slide) => slide.id === activeSlide.id)
        if (!nextSlide) return
        history.dispatch(
          { type: 'updateSlide', slideId: activeSlide.id, slide: nextSlide },
          typingSelectionKey === undefined
            ? undefined
            : {
                typing: {
                  elementId: `${activeSlide.id}:primary-text`,
                  selectionKey: typingSelectionKey
                }
              }
        )
      },
      [activeSlide, history, slides]
    )

    const applyPrimaryTextColor = useCallback(
      (color: string): void => {
        updateActiveSlide({ textColor: color })
        if (!activeNativeSlide || !primaryRichText || primaryRichText.locked) return
        history.breakTypingCoalescing()
        if (primaryRichText.colorStyleId || primaryRichText.textStyleId) {
          history.dispatch({
            type: 'setElementStyleOverrides',
            slideId: activeNativeSlide.id,
            elementId: primaryRichText.id,
            textStyleOverrides: {
              ...primaryRichText.textStyleOverrides,
              color
            }
          })
          return
        }
        updatePrimaryRichText({
          textStyle: {
            ...primaryRichText.textStyle,
            color
          }
        })
      },
      [activeNativeSlide, history, primaryRichText, updateActiveSlide, updatePrimaryRichText]
    )

    const applyFieldsToAllSlides = (fields: Partial<Omit<ProjectSlide, 'id' | 'text'>>): void => {
      const projected = slides.map((slide) => ({ ...slide, ...fields }))
      const nextDocument = syncEditorSlidesIntoDocument(projected, history.document)
      const commands: DeckCommand[] = nextDocument.slides.map((slide) => ({
        type: 'updateSlide',
        slideId: slide.id,
        slide
      }))
      history.dispatch({ type: 'compound', commands })
      toast('Applied to all slides', 'success')
    }

    const applyFieldsToSelection = useCallback(
      (fields: Partial<Omit<ProjectSlide, 'id' | 'text'>>, label: string): void => {
        if (selection.selectedIds.length === 0) return
        const projected = slides.map((slide) =>
          selection.selectedIds.includes(slide.id) ? { ...slide, ...fields } : slide
        )
        const nextDocument = syncEditorSlidesIntoDocument(projected, history.document)
        const commands: DeckCommand[] = selection.selectedIds.flatMap((slideId) => {
          const slide = nextDocument.slides.find((candidate) => candidate.id === slideId)
          return slide ? [{ type: 'updateSlide' as const, slideId, slide }] : []
        })
        if (commands.length === 0) return
        history.dispatch(commands.length === 1 ? commands[0]! : { type: 'compound', commands })
        toast(
          `Applied ${label} to ${commands.length} slide${commands.length === 1 ? '' : 's'}`,
          'success'
        )
      },
      [history, selection.selectedIds, slides, toast]
    )

    const handleAddSlide = (): void => {
      const newId = mintEditorId('add')
      const newSlide: ProjectSlide = {
        id: newId,
        text: `Slide ${slides.length + 1} Content`,
        layout: 'text-only',
        textColor: '#ffffff',
        backgroundType: 'color',
        backgroundColor: '#000000',
        transition: 'fade',
        duration: 0
      }
      const nextDocument = syncEditorSlidesIntoDocument([...slides, newSlide], history.document)
      const nativeSlide = nextDocument.slides.find((slide) => slide.id === newId)
      if (!nativeSlide) return
      history.dispatch({ type: 'insertSlide', slide: nativeSlide, index: slides.length })
      selection.replace(newId)
      setPane('design')
    }

    const handleDuplicateSlide = (slide: ProjectSlide, e: React.MouseEvent): void => {
      e.stopPropagation()
      const newId = mintEditorId('duplicate', slide.id)
      const updated = duplicateSlide(slides, slide, newId)

      const nextDocument = syncEditorSlidesIntoDocument(updated, history.document)
      const nativeSlide = nextDocument.slides.find((candidate) => candidate.id === newId)
      if (!nativeSlide) return
      history.dispatch({
        type: 'insertSlide',
        slide: nativeSlide,
        index: updated.findIndex((candidate) => candidate.id === newId)
      })
      selection.replace(newId)
      toast('Duplicated slide', 'success')
    }

    const deleteSlideIds = useCallback(
      (ids: readonly string[]): boolean => {
        if (ids.length === 0) return false
        const command = buildBulkRemoveSlides(orderedIds, ids)
        if (!command) {
          toast('Decks must have at least one slide', 'danger')
          return false
        }
        const orderedBefore = orderedIds
        history.dispatch(command)
        selection.afterDelete(orderedBefore, ids)
        toast(ids.length === 1 ? 'Deleted slide' : `Deleted ${ids.length} slides`, 'success')
        return true
      },
      [history, orderedIds, selection, toast]
    )

    const handleDeleteSlide = (id: string, e: React.MouseEvent): void => {
      e.stopPropagation()
      deleteSlideIds([id])
    }

    const selectedElementIds = useMemo(() => {
      const raw = layersSelectionIds ?? canvasSelectedIds
      if (!activeNativeSlide) return []
      const present = new Set(activeNativeSlide.elements.map((element) => element.id))
      return raw.filter((id) => present.has(id))
    }, [activeNativeSlide, canvasSelectedIds, layersSelectionIds])

    const deleteSelectedElements = useCallback((): boolean => {
      if (!activeNativeSlide || selectedElementIds.length === 0) return false
      const command = buildRemoveUnlockedElementsCommand(activeNativeSlide, selectedElementIds)
      if (!command) return false
      history.dispatch(command)
      setCanvasSelectedElementId(null)
      setCanvasSelectedIds([])
      setLayersSelectionIds(null)
      elementSelectionRef.current?.clear()
      return true
    }, [activeNativeSlide, elementSelectionRef, history, selectedElementIds])

    /** True when canvas/layers has an element selection (including locked-only). */
    const hasElementSelection = shouldConsumeElementDeleteKey(selectedElementIds)

    const duplicateSelectedElements = useCallback((): boolean => {
      if (!activeNativeSlide || selectedElementIds.length === 0) return false
      const sources = selectedElementIds
        .map((id) => activeNativeSlide.elements.find((candidate) => candidate.id === id))
        .filter((element): element is NativeElement => element !== undefined)
      const clones = cloneElementsForDuplicate(sources)
      if (clones.length === 0) return false
      const command = createPasteCommand(
        { version: DECK_CLIPBOARD_VERSION, kind: 'elements', elements: clones },
        activeNativeSlide.id,
        { seed: mintEditorId('duplicate-element') }
      )
      history.dispatch(command)
      return true
    }, [activeNativeSlide, history, mintEditorId, selectedElementIds])

    const handleBulkDelete = useCallback((): void => {
      deleteSlideIds(selection.selectedIds)
    }, [deleteSlideIds, selection.selectedIds])

    const handleBulkDuplicate = useCallback((): void => {
      const { command, newIds } = buildBulkDuplicateSlides(
        history.document.slides,
        selection.selectedIds
      )
      if (newIds.length === 0) return
      history.dispatch(command)
      selection.replace(newIds[newIds.length - 1]!)
      toast(
        newIds.length === 1 ? 'Duplicated slide' : `Duplicated ${newIds.length} slides`,
        'success'
      )
    }, [history, selection, toast])

    const handleBulkCopy = useCallback(async (): Promise<void> => {
      const nativeSlides = history.document.slides.filter((slide) =>
        selection.selectedIds.includes(slide.id)
      )
      if (nativeSlides.length === 0 || !navigator.clipboard?.writeText) return
      try {
        await navigator.clipboard.writeText(
          serializeDeckClipboard({
            version: DECK_CLIPBOARD_VERSION,
            kind: 'slides',
            slides: nativeSlides
          })
        )
        toast(
          nativeSlides.length === 1 ? 'Copied slide' : `Copied ${nativeSlides.length} slides`,
          'success'
        )
      } catch (err) {
        console.error('Failed to copy slides:', err)
        toast('Unable to write clipboard', 'danger')
      }
    }, [history.document.slides, selection.selectedIds, toast])

    const handleMoveSlide = (id: string, direction: 'up' | 'down', e: React.MouseEvent): void => {
      e.stopPropagation()
      const updated = moveSlide(slides, id, direction)
      if (updated === slides) return
      history.dispatch({
        type: 'reorderSlide',
        slideId: id,
        toIndex: updated.findIndex((slide) => slide.id === id)
      })
    }

    const pasteDeckText = useCallback(
      (text: string): void => {
        if (!selectedSlideId) return
        const internal = parseDeckClipboard(text, { assetExists })
        if (internal.ok) {
          const command = createPasteCommand(internal.value, selectedSlideId)
          history.dispatch(command)
          if (command.type === 'pasteSlides' && command.slides[0]) {
            selection.replace(command.slides[0].id)
          }
          return
        }
        if (internal.code === 'missing_asset') {
          toast(internal.message, 'danger')
          return
        }
        if (text.trimStart().startsWith('{')) {
          toast(internal.message, 'danger')
          return
        }
        if (!text) return
        const trimmed = text.trim()
        if (/\.(png|jpe?g|gif|svg|webp)$/i.test(trimmed)) {
          if (!assetExists(trimmed)) {
            toast('Clipboard asset is unavailable', 'danger')
            return
          }
          history.dispatch(createPasteCommand(imageClipboardPayload(trimmed), selectedSlideId))
          return
        }
        // Plain text is visible in the current editor as slide text, not as a free element.
        updateActiveSlide({ text })
      },
      [history, selectedSlideId, selection, toast, updateActiveSlide, assetExists]
    )

    const handleNativePaste = useCallback(
      (event: React.ClipboardEvent<HTMLDivElement>): void => {
        if (isTextEntryTarget(event.target)) return
        const text = event.clipboardData?.getData('text/plain')
        if (!text) return
        event.preventDefault()
        pasteDeckText(text)
      },
      [pasteDeckText]
    )

    const moveSelectionCursor = useCallback(
      (delta: number, extend: boolean): boolean => {
        if (orderedIds.length === 0) return true
        const currentId = selection.cursorId ?? selection.primaryId ?? orderedIds[0]!
        const currentIndex = Math.max(0, orderedIds.indexOf(currentId))
        const nextIndex = Math.max(0, Math.min(orderedIds.length - 1, currentIndex + delta))
        const nextId = orderedIds[nextIndex]!
        selection.moveCursor(nextId, orderedIds, extend)
        return true
      },
      [orderedIds, selection]
    )

    const jumpSelectionCursor = useCallback(
      (to: 'start' | 'end', extend: boolean): boolean => {
        if (orderedIds.length === 0) return true
        const nextId = to === 'start' ? orderedIds[0]! : orderedIds[orderedIds.length - 1]!
        selection.moveCursor(nextId, orderedIds, extend)
        return true
      },
      [orderedIds, selection]
    )

    const keyboardHandlers = useMemo<KeyboardScopeHandlers>(
      () => ({
        'Ctrl+Z': (event) => {
          const target = event.target as HTMLElement | null
          // Deck title is local React state, not document history — keep browser undo there.
          if (target?.closest('[data-deck-meta="title"]')) return false
          history.undo()
          return true
        },
        'Ctrl+Shift+Z': (event) => {
          const target = event.target as HTMLElement | null
          if (target?.closest('[data-deck-meta="title"]')) return false
          history.redo()
          return true
        },
        'Ctrl+Y': (event) => {
          const target = event.target as HTMLElement | null
          if (target?.closest('[data-deck-meta="title"]')) return false
          history.redo()
          return true
        },
        ArrowUp: (event) => {
          if (isTextEntryTarget(event.target)) return false
          return moveSelectionCursor(-1, false)
        },
        ArrowDown: (event) => {
          if (isTextEntryTarget(event.target)) return false
          return moveSelectionCursor(1, false)
        },
        'Shift+ArrowUp': (event) => {
          if (isTextEntryTarget(event.target)) return false
          return moveSelectionCursor(-1, true)
        },
        'Shift+ArrowDown': (event) => {
          if (isTextEntryTarget(event.target)) return false
          return moveSelectionCursor(1, true)
        },
        Home: (event) => {
          if (isTextEntryTarget(event.target)) return false
          return jumpSelectionCursor('start', false)
        },
        End: (event) => {
          if (isTextEntryTarget(event.target)) return false
          return jumpSelectionCursor('end', false)
        },
        'Shift+Home': (event) => {
          if (isTextEntryTarget(event.target)) return false
          return jumpSelectionCursor('start', true)
        },
        'Shift+End': (event) => {
          if (isTextEntryTarget(event.target)) return false
          return jumpSelectionCursor('end', true)
        },
        'Ctrl+A': (event) => {
          if (isTextEntryTarget(event.target)) return false
          selection.selectAll(orderedIds)
          return true
        },
        Escape: () => {
          // Always consume so live-output clear does not run under deck-editor.
          // Element selection clears before slide ordered-selection (VRS-155).
          const elementSelection = elementSelectionRef.current
          if (elementSelection && elementSelection.selectedCount > 0) {
            elementSelection.clear()
            return true
          }
          if (gestureCancelRef.current) {
            gestureCancelRef.current()
          }
          selection.clear()
          return true
        },
        Delete: (event) => {
          if (isTextEntryTarget(event.target)) return false
          // Element selection (including locked-only) must never fall through to slide delete.
          if (hasElementSelection) {
            deleteSelectedElements()
            return true
          }
          handleBulkDelete()
          return true
        },
        Backspace: (event) => {
          if (isTextEntryTarget(event.target)) return false
          if (hasElementSelection) {
            deleteSelectedElements()
            return true
          }
          handleBulkDelete()
          return true
        },
        'Ctrl+D': (event) => {
          if (isTextEntryTarget(event.target)) return false
          if (duplicateSelectedElements()) return true
          return false
        }
      }),
      [
        deleteSelectedElements,
        duplicateSelectedElements,
        handleBulkDelete,
        hasElementSelection,
        history,
        jumpSelectionCursor,
        moveSelectionCursor,
        orderedIds,
        selection
      ]
    )
    const deckEditorScope = useKeyboardScope('deck-editor', keyboardHandlers)

    const handleDragStart = (event: DragStartEvent): void => {
      const id = String(event.active.id)
      setActiveDragId(id)
      setOverDragId(id)
      if (!selection.isSelected(id)) {
        selection.replace(id)
      }
    }

    const handleDragOver = (event: DragOverEvent): void => {
      setOverDragId(event.over ? String(event.over.id) : null)
    }

    const clearDragState = (): void => {
      setActiveDragId(null)
      setOverDragId(null)
    }

    const handleDragCancel = (): void => {
      clearDragState()
    }

    const handleDragEnd = (event: DragEndEvent): void => {
      const { active, over } = event
      clearDragState()
      if (!over) return
      const activeId = String(active.id)
      const overId = String(over.id)
      if (activeId === overId) return

      const draggingIds = selection.isSelected(activeId) ? selection.selectedIds : [activeId]
      if (draggingIds.includes(overId) && draggingIds.length > 1) return

      const insertBeforeIndex = dropInsertBeforeIndex(orderedIds, activeId, overId)
      if (insertBeforeIndex === null) return
      const command = buildBulkReorderSlides(orderedIds, draggingIds, insertBeforeIndex)
      if (!command) return
      history.dispatch(command)
    }

    // Image browsing via main process dialogue
    const handleBrowseImage = async (): Promise<void> => {
      try {
        const res = await window.api.fs.selectFile([
          { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg'] }
        ])
        if (res.success && res.data) {
          updateActiveSlide({ imagePath: res.data })
        }
      } catch (err) {
        console.error('Failed to browse slide image:', err)
        toast('Failed to select file', 'danger')
      }
    }

    const handleBrowseBackground = async (): Promise<void> => {
      try {
        const res = await window.api.fs.selectFile([
          {
            name: 'Media Backgrounds (Images & Videos)',
            extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'mp4', 'webm', 'mov', 'avi']
          }
        ])
        if (res.success && res.data) {
          const isVideo = classifyMediaPath(res.data) === 'video'
          updateActiveSlide({
            backgroundImage: res.data,
            backgroundType: isVideo ? 'video' : 'image'
          })
        }
      } catch (err) {
        console.error('Failed to browse background media:', err)
        toast('Failed to select file', 'danger')
      }
    }

    const handleSave = useCallback(
      (): Promise<boolean> =>
        saveOnce(async () => {
          if (!title.trim()) {
            toast('Slide deck title cannot be empty', 'danger')
            return false
          }

          history.breakTypingCoalescing()
          const { payload } = serializeDraft()

          try {
            await onSave(deck.id, title.trim(), payload)
            flushSync(() => {
              history.saveRevision()
              setSavedTitle(title.trim())
              setTitle((current) => (current === title ? title.trim() : current))
              setSavedLoop(loop)
            })
            return true
          } catch (err) {
            console.error('Failed to save slide deck:', err)
            return false
          }
        }),
      [saveOnce, title, loop, history, deck.id, onSave, toast, serializeDraft]
    )

    useImperativeHandle(
      ref,
      () => ({
        save: handleSave,
        undo: () => {
          if (!history.canUndo) return false
          history.undo()
          return true
        },
        redo: () => {
          if (!history.canRedo) return false
          history.redo()
          return true
        },
        isDirty: () => isDirty,
        getCommandState: () => ({
          canSave: isDirty,
          canUndo: history.canUndo,
          canRedo: history.canRedo
        })
      }),
      [handleSave, history, isDirty]
    )

    const editText = (element?: NativeElement): void => {
      if (!activeNativeSlide || element?.locked || element?.hidden) return
      if (element?.kind === 'richText') {
        setCanvasSelectedElementId(element.id)
        setLayersSelectionIds([element.id])
        setEditing(element.id)
        return
      }
      if (element && element.kind !== 'shape') return
      const id = mintEditorId('text', 'inline')
      insertNativeElement({
        id,
        kind: 'richText',
        content: {
          blocks: [{ type: 'paragraph', align: 'center', spans: [{ text: '' }] }]
        },
        textStyle: {
          color: activeSlide?.textColor || '#ffffff'
        },
        transform: element?.transform ?? { x: 15, y: 35, w: 70, h: 30 },
        zIndex: Math.max(0, ...activeNativeSlide.elements.map((e) => e.zIndex)) + 1
      })
      setEditing(id)
    }
    const handleClose = (): void => {
      onClose()
    }

    return (
      <div
        {...deckEditorScope}
        onPaste={handleNativePaste}
        aria-busy={isSaving}
        className="@container/deck editor-frame bg-background select-none border border-border-subtle rounded-md"
      >
        <div className="px-sm py-xs border-b border-border-subtle bg-background-secondary/30 flex flex-wrap items-center gap-xs shrink-0">
          {studio && (
            <Button
              size="xs"
              onClick={() => {
                launched.current = history.document
                void window.api.studio?.open(session()).catch(() => {
                  launched.current = null
                  toast('Could not open Studio', 'warning')
                })
              }}
            >
              Open in Studio
            </Button>
          )}
          {hasElementSelection && activeNativeSlide && (
            <Button
              size="xs"
              onClick={() =>
                void copyStudio({
                  kind: 'elements',
                  elements: activeNativeSlide.elements.filter((e) =>
                    selectedElementIds.includes(e.id)
                  )
                }).catch(() => toast('Copy failed', 'warning'))
              }
            >
              Copy layers
            </Button>
          )}
          {editorActions && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              aria-label="Output themes"
              title="Open Theme & Style Editor"
              onClick={editorActions.themes}
            >
              <Swatches size={15} />
              <span className="hidden @[590px]/deck:inline">Output themes</span>
            </Button>
          )}
          <Button
            size="xs"
            variant="ghost"
            aria-label="Deck styles"
            title="Deck styles"
            onClick={() => setStyles(true)}
          >
            <PaintBrush size={15} />
            <span className="hidden @[590px]/deck:inline">Deck styles</span>
          </Button>
          <Modal title="Deck styles" isOpen={styles} onClose={() => setStyles(false)} size="lg">
            <Button size="xs" onClick={() => exportStudio(session())}>
              Export Studio session
            </Button>
            <DesignResourcesPanel
              document={history.document}
              onDispatch={(command) => history.dispatch(command)}
              onApplyLayout={(layoutId) => {
                const layout = (history.document.layouts ?? []).find((item) => item.id === layoutId)
                if (!layout || !activeNativeSlide) return
                setLayoutApplyTarget(layout)
                setLayoutApplyOpen(true)
              }}
            />
          </Modal>
          <Input
            type="text"
            data-deck-meta="title"
            aria-label="Deck title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="min-w-[7rem] flex-1 h-8 text-xs font-semibold"
            placeholder="Deck title"
          />
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => {
              if (isDirty && !isSaving) void handleSave()
            }}
            aria-disabled={!isDirty || isSaving}
            aria-busy={isSaving}
          >
            <FloppyDisk size={14} /> {recovered ? 'Save as copy' : 'Save'}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={handleClose}>
            <X size={14} /> Close
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-xs px-sm py-1 border-b border-border-subtle @[900px]/deck:hidden">
          <SegmentedControl
            aria-label="Deck editor view"
            value={pane}
            onChange={setPane}
            items={[
              { id: 'slides', label: 'Slides' },
              { id: 'design', label: 'Design' },
              { id: 'properties', label: 'Properties' }
            ]}
          />
          <span className="text-xs text-text-secondary tabular-nums">
            {selection.cursorId ? orderedIds.indexOf(selection.cursorId) + 1 : 0} / {slides.length}
          </span>
        </div>
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left column: Slide thumbnails */}
          <div
            className={`w-full @[900px]/deck:w-[18%] shrink-0 border-r border-border-subtle bg-background-elevated/40 ${pane === 'slides' ? 'flex' : 'hidden'} @[900px]/deck:flex flex-col overflow-hidden`}
          >
            <div className="px-md py-sm border-b border-border-subtle bg-background-secondary/20 flex items-center justify-between shrink-0">
              <SegmentedControl
                aria-label="Slide navigation"
                value={sidebar}
                onChange={setSidebar}
                items={[
                  { id: 'slides', label: 'Slides' },
                  { id: 'layers', label: 'Layers' }
                ]}
              />
              <span className="text-[11px] text-text-muted font-mono">
                {slides.length} {slides.length === 1 ? 'slide' : 'slides'}
              </span>
            </div>
            {sidebar === 'layers' ? (
              <div className="overflow-auto">
                {activeNativeSlide && (
                  <LayersPanel
                    slide={activeNativeSlide}
                    selectedIds={selectedElementIds}
                    onSelect={(ids) => {
                      setLayersSelectionIds(ids)
                      setCanvasSelectedIds(ids)
                      setCanvasSelectedElementId(ids[ids.length - 1] ?? null)
                    }}
                    onBringToFront={() =>
                      dispatchElementCommand(
                        buildBringToFrontCommand(activeNativeSlide, selectedElementIds)
                      )
                    }
                    onSendToBack={() =>
                      dispatchElementCommand(
                        buildSendToBackCommand(activeNativeSlide, selectedElementIds)
                      )
                    }
                    onToggleLock={() => {
                      const ids = selectedElementIds
                      const anyUnlocked = ids.some((id) => {
                        const el = activeNativeSlide.elements.find((e) => e.id === id)
                        return el && !el.locked
                      })
                      dispatchElementCommand(
                        buildSetLockedCommand(activeNativeSlide, ids, anyUnlocked)
                      )
                    }}
                    onToggleHide={() => {
                      const ids = selectedElementIds
                      const anyVisible = ids.some((id) => {
                        const el = activeNativeSlide.elements.find((e) => e.id === id)
                        return el && !el.hidden
                      })
                      dispatchElementCommand(
                        buildSetHiddenCommand(activeNativeSlide, ids, anyVisible)
                      )
                    }}
                    onRename={(elementId, name) =>
                      dispatchElementCommand(
                        buildRenameElementCommand(activeNativeSlide, elementId, name)
                      )
                    }
                    onGroup={() => {
                      const result = buildGroupElementsCommand(
                        activeNativeSlide,
                        selectedElementIds,
                        { seed: mintEditorId('group') }
                      )
                      if (result.ok) history.dispatch(result.command)
                      else if (result.reason === 'depth_exceeded') {
                        toast('Group nesting depth exceeded', 'danger')
                      } else if (result.reason === 'legacy') {
                        toast('Cannot group legacy layout markers', 'danger')
                      }
                    }}
                    onUngroup={() => {
                      const result = buildUngroupElementsCommand(
                        activeNativeSlide,
                        selectedElementIds
                      )
                      if (result.ok) history.dispatch(result.command)
                    }}
                  />
                )}
              </div>
            ) : (
              <>
                <div className="sr-only" aria-live="polite" aria-atomic="true">
                  {selectedCount === 0
                    ? 'No slides selected'
                    : `${selectedCount} slide${selectedCount === 1 ? '' : 's'} selected`}
                </div>

                {selectedCount > 1 && (
                  <div className="px-sm py-xs border-b border-border-subtle bg-background-secondary/30 flex flex-wrap gap-2xs shrink-0">
                    <span className="w-full text-[11px] font-semibold text-text-secondary mb-3xs">
                      {selectedCount} slides selected
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleBulkDuplicate}
                      className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-[3px] bg-background border border-border rounded text-[11px] font-semibold text-text-primary cursor-pointer"
                    >
                      <Copy size={10} className="mr-3xs inline" />
                      Duplicate
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleBulkCopy()}
                      className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-[3px] bg-background border border-border rounded text-[11px] font-semibold text-text-primary cursor-pointer"
                    >
                      Copy
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleBulkDelete}
                      className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-[3px] bg-background border border-border rounded text-[11px] font-semibold text-status-danger cursor-pointer"
                    >
                      <Trash size={10} className="mr-3xs inline" />
                      Delete
                    </Button>
                    {activeSlide && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            applyFieldsToSelection(
                              {
                                textColor: activeSlide.textColor,
                                layout: activeSlide.layout,
                                transition: activeSlide.transition,
                                transitionDuration: activeSlide.transitionDuration,
                                duration: activeSlide.duration
                              },
                              'style'
                            )
                          }
                          className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-[3px] bg-background border border-border rounded text-[11px] font-semibold text-text-primary cursor-pointer"
                          title="Apply primary slide style to selection"
                        >
                          <PaintBrush size={10} className="mr-3xs inline" />
                          Style
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            applyFieldsToSelection(
                              {
                                backgroundType: activeSlide.backgroundType,
                                backgroundColor: activeSlide.backgroundColor,
                                backgroundImage: activeSlide.backgroundImage
                              },
                              'background'
                            )
                          }
                          className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-[3px] bg-background border border-border rounded text-[11px] font-semibold text-text-primary cursor-pointer"
                          title="Apply primary slide background to selection"
                        >
                          <Square size={10} className="mr-3xs inline" />
                          Background
                        </Button>
                      </>
                    )}
                  </div>
                )}

                <div
                  className="flex-1 overflow-y-auto p-sm grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-sm content-start scrollbar-thin"
                  role="listbox"
                  aria-label="Slide thumbnails"
                  aria-multiselectable="true"
                >
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragStart={handleDragStart}
                    onDragOver={handleDragOver}
                    onDragEnd={handleDragEnd}
                    onDragCancel={handleDragCancel}
                  >
                    <SortableContext items={orderedIds} strategy={rectSortingStrategy}>
                      {slides.map((slide, idx) => {
                        const isSelected = selection.isSelected(slide.id)
                        const activeIndex =
                          activeDragId !== null ? orderedIds.indexOf(activeDragId) : -1
                        const overIndex = overDragId !== null ? orderedIds.indexOf(overDragId) : -1
                        const isDropTarget =
                          activeDragId !== null &&
                          overDragId === slide.id &&
                          !selection.isSelected(slide.id)
                        const showInsertBefore = isDropTarget && activeIndex > overIndex
                        const showInsertAfter = isDropTarget && activeIndex < overIndex
                        return (
                          <SortableSlideCard
                            key={slide.id}
                            slide={slide}
                            index={idx}
                            total={slides.length}
                            isSelected={isSelected}
                            isCursor={selection.cursorId === slide.id}
                            showInsertBefore={showInsertBefore}
                            showInsertAfter={showInsertAfter}
                            isDragActive={activeDragId !== null}
                            onSelect={(e) => {
                              // Avoid selecting when the click is on an action button.
                              if ((e.target as HTMLElement).closest('button')) return
                              selection.applyPointerEvent(slide.id, orderedIds, e)
                              if (!e.ctrlKey && !e.metaKey && !e.shiftKey) setPane('design')
                            }}
                            onMove={(direction, e) => handleMoveSlide(slide.id, direction, e)}
                            onDuplicate={(e) => handleDuplicateSlide(slide, e)}
                            onDelete={(e) => handleDeleteSlide(slide.id, e)}
                          />
                        )
                      })}
                    </SortableContext>
                    <DragOverlay>
                      {activeDragId ? (
                        <div className="aspect-video w-48 rounded border border-action-primary bg-background shadow-md p-xs text-[11px] font-semibold text-text-secondary flex items-center justify-center">
                          {selectedCount > 1 ? `Moving ${selectedCount} slides` : 'Moving slide'}
                        </div>
                      ) : null}
                    </DragOverlay>
                  </DndContext>
                </div>

                <div className="p-sm border-t border-border-subtle shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleAddSlide}
                    className="h-auto min-h-0 [&_svg]:size-[unset] w-full flex items-center justify-center gap-xs py-sm bg-action-primary/10 hover:bg-action-primary/20 text-action-primary text-[11px] font-bold uppercase rounded border-0 cursor-pointer active:scale-95 transition-all duration-fast select-none"
                  >
                    <Plus size={12} weight="bold" />
                    Add Slide
                  </Button>
                </div>
              </>
            )}{' '}
          </div>

          {/* Center Panel: Design canvas & Content form */}
          <div
            onKeyDownCapture={(e) => {
              if (
                e.key === 'Enter' &&
                !isTextEntryTarget(e.target) &&
                selectedCanvasElement &&
                (e.target as Element).closest('[data-testid="design-canvas"]')
              ) {
                e.preventDefault()
                editText(selectedCanvasElement)
              }
            }}
            className={`flex-1 min-w-0 [container-type:size] bg-background-secondary/10 overflow-hidden justify-center p-xs @[900px]/deck:p-md ${pane === 'design' ? 'flex' : 'hidden'} @[900px]/deck:flex flex-col items-center gap-xs select-none`}
          >
            {activeSlide && activeNativeSlide ? (
              <>
                <DesignCanvas
                  onEditText={editText}
                  inlineId={editing}
                  inlineEditor={
                    <RichTextEditor
                      key={`${selectedSlideId}:${editing ?? ''}`}
                      value={
                        activeNativeSlide.elements.find(
                          (element): element is NativeRichTextElement =>
                            element.id === editing && element.kind === 'richText'
                        )?.content ?? primaryRichDocument
                      }
                      disabled={
                        activeNativeSlide.elements.find((element) => element.id === editing)
                          ?.locked === true
                      }
                      pendingMarks={pendingMarks}
                      onPendingMarksChange={setPendingMarks}
                      className="w-full min-h-[1.2em] bg-transparent border-0 p-0 focus:outline-none"
                      textStyle={(() => {
                        const target = activeNativeSlide.elements.find(
                          (element): element is NativeRichTextElement =>
                            element.id === editing && element.kind === 'richText'
                        )
                        if (!target) return primaryResolvedStyles.textStyle
                        return (
                          resolveElementStyles(history.document, target).textStyle ??
                          target.textStyle
                        )
                      })()}
                      fontScale={(() => {
                        const target = activeNativeSlide.elements.find(
                          (element): element is NativeRichTextElement =>
                            element.id === editing && element.kind === 'richText'
                        )
                        if (!target) return undefined
                        const resolved = resolveElementStyles(history.document, target)
                        return measureAuthoredOverflowFromGeometry(
                          target.content,
                          resolved.textStyle ?? target.textStyle,
                          resolved.boxStyle ?? target.boxStyle,
                          Math.max(
                            40,
                            (target.transform.w / 100) * history.document.referenceWidth
                          ),
                          Math.max(
                            24,
                            (target.transform.h / 100) * history.document.referenceHeight
                          )
                        ).scale
                      })()}
                      referenceWidth={history.document.referenceWidth}
                      onChange={(next, meta) => {
                        setRichTextRange(meta.range)
                        updatePrimaryRichText(
                          { content: next },
                          meta.selectionKey,
                          editing ?? undefined
                        )
                      }}
                      onSelectionChange={(range) => {
                        setRichTextRange((prev) => {
                          const key = `${range.start.blockIndex}:${range.start.offset}-${range.end.blockIndex}:${range.end.offset}`
                          const prevKey = `${prev.start.blockIndex}:${prev.start.offset}-${prev.end.blockIndex}:${prev.end.offset}`
                          if (key !== prevKey) history.breakTypingCoalescing()
                          return range
                        })
                      }}
                      autoFocus
                      onBlur={() => {
                        history.breakTypingCoalescing()
                        setEditing(null)
                      }}
                      onRequestExit={() => {
                        history.breakTypingCoalescing()
                        setEditing(null)
                      }}
                    />
                  }
                  key={activeNativeSlide.id}
                  slide={activeNativeSlide}
                  document={history.document}
                  referenceWidth={history.document.referenceWidth}
                  referenceHeight={history.document.referenceHeight}
                  onCommitTransforms={commitElementTransforms}
                  selectionRef={elementSelectionRef}
                  gestureCancelRef={gestureCancelRef}
                  externalSelectionIds={layersSelectionIds}
                  assetExists={assetExists}
                  onRelinkAsset={(elementId) => {
                    void handleRelinkAsset(elementId)
                  }}
                  onSelectionChange={(ids, primaryId) => {
                    setCanvasSelectedElementId(primaryId)
                    setCanvasSelectedIds(ids)
                    setLayersSelectionIds(null)
                  }}
                  className="w-full max-w-[860px] min-h-0 flex-1"
                />

                <div className="order-first max-w-[860px] w-full flex flex-col gap-sm">
                  <div
                    className="flex flex-wrap items-center gap-2xs"
                    data-testid="element-insert-toolbar"
                  >
                    <Button size="xs" variant="ghost" onClick={() => editText()}>
                      Text
                    </Button>
                    <Dropdown
                      trigger={
                        <Button size="xs" variant="ghost">
                          Shape ▾
                        </Button>
                      }
                      items={[
                        {
                          id: 'rect',
                          label: 'Rectangle',
                          onClick: () => handleInsertShape('rect')
                        },
                        {
                          id: 'ellipse',
                          label: 'Ellipse',
                          onClick: () => handleInsertShape('ellipse')
                        },
                        { id: 'line', label: 'Line', onClick: () => handleInsertShape('line') }
                      ]}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-[11px]"
                      data-testid="insert-image"
                      onClick={() => {
                        void handleInsertImage()
                      }}
                    >
                      Image
                    </Button>
                    <div aria-hidden="true" className="mx-xs h-4 w-px bg-border-subtle" />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-[11px]"
                      data-testid="duplicate-element"
                      disabled={selectedElementIds.length === 0}
                      onClick={() => {
                        duplicateSelectedElements()
                      }}
                    >
                      Duplicate
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-[11px]"
                      data-testid="delete-element"
                      disabled={
                        selectedElementIds.length === 0 ||
                        !selectedElementIds.some((id) => {
                          const el = activeNativeSlide.elements.find(
                            (candidate) => candidate.id === id
                          )
                          return el && !el.locked
                        })
                      }
                      onClick={() => {
                        deleteSelectedElements()
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </div>

                {layoutApplyTarget && activeNativeSlide ? (
                  <LayoutApplyDialog
                    isOpen={layoutApplyOpen}
                    onClose={() => {
                      setLayoutApplyOpen(false)
                      setLayoutApplyTarget(null)
                    }}
                    slide={activeNativeSlide}
                    layout={layoutApplyTarget}
                    onApply={(mode: LayoutApplyMode, confirmDestructive: boolean) => {
                      history.dispatch({
                        type: 'applyLayout',
                        slideId: activeNativeSlide.id,
                        layoutId: layoutApplyTarget.id,
                        mode,
                        confirmDestructive
                      })
                      setLayoutApplyOpen(false)
                      setLayoutApplyTarget(null)
                    }}
                  />
                ) : null}
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-text-muted">
                <span>Select or add a slide to start editing</span>
              </div>
            )}
          </div>

          {/* Right column: Slide properties sidebar */}
          <div
            className={`w-full @[900px]/deck:w-[18%] shrink-0 border-l border-border-subtle bg-background-elevated/40 ${pane === 'properties' ? 'flex' : 'hidden'} @[900px]/deck:flex flex-col editor-pane`}
          >
            <div className="px-md py-sm border-b border-border-subtle bg-background-secondary/20 shrink-0">
              <span className="text-[11px] font-bold text-text-secondary uppercase">
                Properties
              </span>
            </div>

            {activeSlide && activeNativeSlide && selectedCanvasElement ? (
              <>
                <div className="max-w-[500px] w-full bg-background border border-border-subtle p-md rounded-md flex flex-col gap-md">
                  {selectedCanvasElement && selectedCanvasElement.kind !== 'richText' ? (
                    <ShapeMediaInspector
                      element={selectedCanvasElement}
                      disabled={selectedCanvasElement.locked === true}
                      onRelink={() => {
                        void handleRelinkAsset(selectedCanvasElement.id)
                      }}
                      onChange={(next) => {
                        history.dispatch({
                          type: 'updateElement',
                          slideId: activeNativeSlide.id,
                          elementId: next.id,
                          element: next
                        })
                      }}
                    />
                  ) : null}
                  {selectedCanvasElement?.kind === 'richText' && (
                    <>
                      <div className="flex flex-col gap-2xs">
                        <label className="text-[11px] font-bold text-text-secondary uppercase">
                          Style
                        </label>
                        <TextFormatToolbar
                          document={primaryRichDocument}
                          range={richTextRange}
                          disabled={primaryRichText?.locked === true}
                          pendingMarks={pendingMarks}
                          onPendingMarksChange={setPendingMarks}
                          onDocumentChange={(next) => {
                            history.breakTypingCoalescing()
                            setPendingMarks([])
                            updatePrimaryRichText({ content: next })
                          }}
                        />
                        <TextBoxInspector
                          boxStyle={primaryResolvedStyles.boxStyle ?? primaryRichText?.boxStyle}
                          textStyle={primaryResolvedStyles.textStyle ?? primaryRichText?.textStyle}
                          resolvedFontSizePt={overflowStatus?.resolvedFontSizePt}
                          overflowWarning={overflowStatus?.warning}
                          unresolvedOverflow={overflowStatus?.unresolvedOverflow}
                          disabled={primaryRichText?.locked === true}
                          textStyleId={primaryRichText?.textStyleId ?? null}
                          boxStyleId={primaryRichText?.boxStyleId ?? null}
                          colorStyleId={primaryRichText?.colorStyleId ?? null}
                          namedStyleOptions={(history.document.namedStyles ?? []).map((style) => ({
                            id: style.id,
                            name: style.name,
                            kind: style.kind
                          }))}
                          onAttachStyle={(patch) => {
                            if (!activeNativeSlide || !primaryRichText) return
                            history.breakTypingCoalescing()
                            history.dispatch({
                              type: 'attachElementStyle',
                              slideId: activeNativeSlide.id,
                              elementId: primaryRichText.id,
                              ...patch
                            })
                          }}
                          onDetachStyles={() => {
                            if (!activeNativeSlide || !primaryRichText) return
                            history.breakTypingCoalescing()
                            history.dispatch({
                              type: 'detachElementStyles',
                              slideId: activeNativeSlide.id,
                              elementId: primaryRichText.id
                            })
                          }}
                          onClearOverrides={() => {
                            if (!activeNativeSlide || !primaryRichText) return
                            history.breakTypingCoalescing()
                            history.dispatch({
                              type: 'setElementStyleOverrides',
                              slideId: activeNativeSlide.id,
                              elementId: primaryRichText.id,
                              textStyleOverrides: null,
                              boxStyleOverrides: null
                            })
                          }}
                          onChange={({ boxStyle, textStyle }) => {
                            if (!activeNativeSlide || !primaryRichText) return
                            history.breakTypingCoalescing()
                            const attachedText = Boolean(primaryRichText.textStyleId)
                            const attachedBox = Boolean(primaryRichText.boxStyleId)

                            if (!attachedText && !attachedBox) {
                              updatePrimaryRichText({ boxStyle, textStyle })
                              return
                            }

                            let baseText: TextStyle = {}
                            if (attachedText && primaryRichText.textStyleId) {
                              try {
                                const named = resolveNamedStyle(
                                  history.document,
                                  primaryRichText.textStyleId,
                                  'text'
                                )
                                if (named.kind === 'text') baseText = { ...named.textStyle }
                              } catch {
                                baseText = {}
                              }
                            }
                            if (primaryRichText.colorStyleId) {
                              try {
                                const named = resolveNamedStyle(
                                  history.document,
                                  primaryRichText.colorStyleId,
                                  'color'
                                )
                                if (named.kind === 'color') {
                                  baseText = { ...baseText, color: named.color }
                                }
                              } catch {
                                /* keep baseText */
                              }
                            }

                            let baseBox: BoxStyle = {}
                            if (attachedBox && primaryRichText.boxStyleId) {
                              try {
                                const named = resolveNamedStyle(
                                  history.document,
                                  primaryRichText.boxStyleId,
                                  'box'
                                )
                                if (named.kind === 'box') baseBox = { ...named.boxStyle }
                              } catch {
                                baseBox = {}
                              }
                            }

                            const localPatch: {
                              boxStyle?: BoxStyle
                              textStyle?: TextStyle
                            } = {}
                            if (!attachedText && textStyle) localPatch.textStyle = textStyle
                            if (!attachedBox && boxStyle) localPatch.boxStyle = boxStyle
                            if (Object.keys(localPatch).length > 0) {
                              updatePrimaryRichText(localPatch)
                            }

                            history.dispatch({
                              type: 'setElementStyleOverrides',
                              slideId: activeNativeSlide.id,
                              elementId: primaryRichText.id,
                              ...(attachedText && textStyle
                                ? {
                                    textStyleOverrides: styleOverridesFromBase(baseText, textStyle)
                                  }
                                : {}),
                              ...(attachedBox && boxStyle
                                ? {
                                    boxStyleOverrides: styleOverridesFromBase(baseBox, boxStyle)
                                  }
                                : {})
                            })
                          }}
                        />
                        <div className="flex flex-col gap-2xs mt-2xs">
                          <label className="text-[11px] font-bold text-text-secondary uppercase">
                            Text Color
                          </label>
                          <div className="flex items-center gap-xs">
                            {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native color input */}
                            <input
                              type="color"
                              value={
                                primaryResolvedStyles.textStyle?.color ||
                                activeSlide.textColor ||
                                '#ffffff'
                              }
                              onChange={(e) => {
                                applyPrimaryTextColor(e.target.value)
                              }}
                              className="h-7 w-12 border border-border bg-transparent p-0 rounded cursor-pointer"
                            />
                            <span className="text-[11px] font-mono text-text-secondary">
                              {primaryResolvedStyles.textStyle?.color ||
                                activeSlide.textColor ||
                                '#ffffff'}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                applyFieldsToAllSlides({
                                  textColor: activeSlide.textColor || '#ffffff'
                                })
                              }
                              className="h-auto min-h-0 [&_svg]:size-[unset] ml-auto px-sm py-[3px] bg-background-secondary border border-border hover:bg-background rounded text-[11px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none"
                            >
                              Apply to all
                            </Button>
                          </div>
                          <div className="grid grid-cols-5 gap-3xs">
                            {TEXT_COLOR_PRESETS.map((preset) => (
                              <Button
                                key={preset.value}
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  applyPrimaryTextColor(preset.value)
                                }}
                                className="h-5 min-h-0 [&_svg]:size-[unset] rounded border border-border cursor-pointer transition-transform duration-fast active:scale-90"
                                style={{ backgroundColor: preset.value }}
                                title={preset.name}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
                <details>
                  <summary className="p-2 cursor-pointer text-xs">Transform</summary>
                  <TransformInspector
                    transform={selectedCanvasElement.transform}
                    disabled={selectedCanvasElement.locked === true}
                    onChange={(t) =>
                      commitElementTransforms(new Map([[selectedCanvasElement.id, t]]))
                    }
                  />
                </details>
              </>
            ) : (
              <>
                {activeSlide && (
                  <div className="p-2">
                    {
                      <>
                        {' '}
                        {/* 2. Layout Selection */}
                        <div className="flex flex-col gap-2xs">
                          <label className="text-[11px] font-bold text-text-secondary uppercase">
                            Layout Preset
                          </label>
                          <div className="grid grid-cols-[repeat(auto-fit,minmax(86px,1fr))] gap-2xs">
                            {(
                              [
                                { id: 'text-only', label: 'Text Only', icon: <TextT size={12} /> },
                                {
                                  id: 'image-only',
                                  label: 'Image Only',
                                  icon: <Image size={12} />
                                },
                                {
                                  id: 'split-horizontal',
                                  label: 'Horizontal',
                                  icon: <span className="text-[11px] font-bold font-mono">◧</span>
                                },
                                {
                                  id: 'split-vertical',
                                  label: 'Vertical',
                                  icon: <span className="text-[11px] font-bold font-mono">◰</span>
                                },
                                {
                                  id: 'lower-third',
                                  label: 'Lower 3rd',
                                  icon: (
                                    <span className="text-[11px] font-bold border-b border-text-primary px-[1px]">
                                      L3
                                    </span>
                                  )
                                }
                              ] as const
                            ).map((l) => (
                              <Button
                                key={l.id}
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => updateActiveSlide({ layout: l.id })}
                                className={`h-auto min-h-0 [&_svg]:size-[unset] flex flex-col items-center justify-center py-sm px-xs gap-3xs border rounded text-[11px] font-semibold cursor-pointer select-none active:scale-95 transition-all ${
                                  activeSlide.layout === l.id
                                    ? 'border-action-primary bg-action-primary/10 text-action-primary'
                                    : 'border-border bg-background-secondary/20 text-text-secondary hover:text-text-primary hover:border-border-strong'
                                }`}
                              >
                                {l.icon}
                                <span>{l.label}</span>
                              </Button>
                            ))}
                          </div>
                        </div>
                        {/* 3. Image Link selector */}
                        {activeSlide.layout !== 'text-only' &&
                          activeSlide.layout !== 'lower-third' && (
                            <div className="flex flex-col gap-2xs">
                              <div className="flex items-center justify-between gap-xs">
                                <label className="text-[11px] font-bold text-text-secondary uppercase">
                                  Slide Graphic Asset (QR, Flyer)
                                </label>
                                {activeSlide.imagePath && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      applyFieldsToAllSlides({ imagePath: activeSlide.imagePath })
                                    }
                                    className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-[3px] bg-background-secondary border border-border hover:bg-background rounded text-[11px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none"
                                  >
                                    Apply to all
                                  </Button>
                                )}
                              </div>
                              <div className="flex items-center gap-xs">
                                <div className="flex-1 min-w-0">
                                  <Input
                                    type="text"
                                    value={activeSlide.imagePath || ''}
                                    readOnly
                                    placeholder="No graphic asset loaded"
                                    className="h-auto min-h-0 bg-background-secondary/35 border border-border rounded px-sm py-[5px] text-[11px] text-text-muted focus:outline-none truncate"
                                  />
                                </div>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={handleBrowseImage}
                                  className="h-auto min-h-0 [&_svg]:size-[unset] px-md py-[5px] bg-background-secondary border border-border hover:bg-background rounded text-[11px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none border-border-subtle"
                                >
                                  Browse
                                </Button>
                                {activeSlide.imagePath && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => updateActiveSlide({ imagePath: undefined })}
                                    className="h-auto min-h-0 [&_svg]:size-[unset] text-status-danger hover:underline text-[11px] font-semibold bg-transparent border-0 cursor-pointer select-none"
                                  >
                                    Clear
                                  </Button>
                                )}
                              </div>
                            </div>
                          )}
                      </>
                    }
                  </div>
                )}
                {/* Deck properties */}
                <div className="p-md border-b border-border-subtle flex flex-col gap-xs shrink-0 bg-background-secondary/10">
                  <span className="text-[11px] font-bold text-text-secondary uppercase">
                    Deck Settings
                  </span>
                  <label className="flex items-center gap-xs cursor-pointer select-none text-xs text-text-primary mt-3xs font-semibold">
                    <Checkbox
                      checked={loop}
                      onCheckedChange={(checked) => setLoop(checked === true)}
                      className="h-3.5 w-3.5 rounded border-border bg-background focus:ring-action-primary text-action-primary cursor-pointer"
                    />
                    <span>Loop Presentation</span>
                  </label>
                  <span className="text-[11px] text-text-muted leading-tight mt-3xs">
                    When enabled, the presentation loops back to the first slide automatically.
                  </span>
                </div>

                {activeSlide ? (
                  <div className="p-md flex flex-col gap-lg">
                    {/* Background Color/Image controls */}
                    <div className="flex flex-col gap-xs">
                      <div className="flex items-center justify-between gap-xs">
                        <span className="text-[11px] font-bold text-text-secondary uppercase">
                          Background
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            applyFieldsToAllSlides({
                              backgroundType: activeSlide.backgroundType,
                              backgroundColor: activeSlide.backgroundColor,
                              backgroundImage: activeSlide.backgroundImage
                            })
                          }
                          className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-[3px] bg-background-secondary border border-border hover:bg-background rounded text-[11px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none"
                        >
                          Apply to all
                        </Button>
                      </div>
                      <Select
                        value={activeSlide.backgroundType || 'none'}
                        onValueChange={(value) =>
                          updateActiveSlide({
                            backgroundType: value as 'color' | 'image' | 'video' | 'none'
                          })
                        }
                      >
                        <SelectTrigger
                          className="w-full h-auto min-h-0 bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none"
                          aria-label="Background type"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">No custom background</SelectItem>
                          <SelectItem value="color">Solid color</SelectItem>
                          <SelectItem value="image">Custom image</SelectItem>
                          <SelectItem value="video">Motion / Video loop</SelectItem>
                        </SelectContent>
                      </Select>

                      {activeSlide.backgroundType === 'color' && (
                        <div className="flex flex-col gap-2xs mt-2xs">
                          <div className="flex items-center gap-xs">
                            {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native color input */}
                            <input
                              type="color"
                              value={activeSlide.backgroundColor || '#000000'}
                              onChange={(e) =>
                                updateActiveSlide({ backgroundColor: e.target.value })
                              }
                              className="h-7 w-12 border border-border bg-transparent p-0 rounded cursor-pointer"
                            />
                            <span className="text-[11px] font-mono text-text-secondary">
                              {activeSlide.backgroundColor || '#000000'}
                            </span>
                          </div>

                          <div className="grid grid-cols-5 gap-3xs mt-3xs">
                            {BG_PRESETS.map((preset) => (
                              <Button
                                key={preset.value}
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => updateActiveSlide({ backgroundColor: preset.value })}
                                className="h-5 min-h-0 [&_svg]:size-[unset] rounded border border-border cursor-pointer transition-transform duration-fast active:scale-90"
                                style={{ backgroundColor: preset.value }}
                                title={preset.name}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {(activeSlide.backgroundType === 'image' ||
                        activeSlide.backgroundType === 'video') && (
                        <div className="flex flex-col gap-2xs mt-2xs">
                          <Input
                            type="text"
                            value={activeSlide.backgroundImage || ''}
                            readOnly
                            placeholder="No media file selected"
                            className="h-auto min-h-0 w-full bg-background-secondary/35 border border-border rounded px-xs py-xs text-[11px] text-text-muted focus:outline-none truncate"
                          />
                          <div className="flex justify-between items-center gap-xs mt-3xs">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={handleBrowseBackground}
                              className="h-auto min-h-0 [&_svg]:size-[unset] px-sm py-2xs bg-background-secondary border border-border hover:bg-background rounded text-[11px] font-semibold text-text-primary cursor-pointer active:scale-95 transition-all select-none border-border-subtle"
                            >
                              Browse File
                            </Button>
                            {activeSlide.backgroundImage && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => updateActiveSlide({ backgroundImage: undefined })}
                                className="h-auto min-h-0 [&_svg]:size-[unset] text-status-danger hover:underline text-[11px] font-semibold bg-transparent border-0 cursor-pointer select-none"
                              >
                                Clear
                              </Button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Timing settings */}
                    <div className="flex flex-col gap-xs">
                      <span className="text-[11px] font-bold text-text-secondary uppercase">
                        Timer / Advanced
                      </span>
                      <div className="flex flex-col gap-3xs">
                        <label className="text-[11px] text-text-secondary font-semibold">
                          Auto-Advance (seconds)
                        </label>
                        <Input
                          type="number"
                          min="0"
                          max="600"
                          value={activeSlide.duration || 0}
                          onChange={(e) =>
                            updateActiveSlide({
                              duration: Math.max(0, parseInt(e.target.value) || 0)
                            })
                          }
                          className="h-auto min-h-0 w-full bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none font-mono"
                          placeholder="0 = manual"
                        />
                        <span className="text-[11px] text-text-muted leading-tight">
                          Set to 0 to advance manually, or set duration to auto-advance during live
                          loops.
                        </span>
                      </div>
                    </div>

                    {/* Transition settings */}
                    <div className="flex flex-col gap-xs">
                      <span className="text-[11px] font-bold text-text-secondary uppercase">
                        Transition
                      </span>
                      <Select
                        value={activeSlide.transition || 'fade'}
                        onValueChange={(value) =>
                          updateActiveSlide({ transition: value as 'cut' | 'fade' })
                        }
                      >
                        <SelectTrigger
                          className="w-full h-auto min-h-0 bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none"
                          aria-label="Transition"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="fade">Fade (Dissolve)</SelectItem>
                          <SelectItem value="cut">Cut (Instant)</SelectItem>
                        </SelectContent>
                      </Select>

                      {activeSlide.transition !== 'cut' && (
                        <div className="flex flex-col gap-3xs mt-2xs">
                          <div className="flex justify-between items-center text-[11px] text-text-secondary font-semibold">
                            <span>Transition Speed (ms)</span>
                            <span className="font-mono text-text-muted">
                              {activeSlide.transitionDuration ?? 300}ms
                            </span>
                          </div>
                          {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native range for transition duration */}
                          <input
                            type="range"
                            min="100"
                            max="3000"
                            step="50"
                            value={activeSlide.transitionDuration ?? 300}
                            onChange={(e) =>
                              updateActiveSlide({
                                transitionDuration: parseInt(e.target.value) || 300
                              })
                            }
                            className="w-full h-1 bg-border rounded-lg appearance-none cursor-pointer accent-action-primary"
                          />
                          <Input
                            type="number"
                            min="100"
                            max="3000"
                            step="50"
                            value={activeSlide.transitionDuration ?? 300}
                            onChange={(e) =>
                              updateActiveSlide({
                                transitionDuration: Math.max(0, parseInt(e.target.value) || 0)
                              })
                            }
                            className="h-auto min-h-0 w-full bg-background border border-border rounded px-xs py-2xs text-xs text-text-primary focus:outline-none font-mono"
                            placeholder="300 ms"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-md text-center text-text-muted text-[11px]">
                    No slide properties active
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    )
  }
)

SlideDeckEditor.displayName = 'SlideDeckEditor'
