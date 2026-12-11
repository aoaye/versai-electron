import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { extractDroppedFilePaths, isExternalFileDrag } from '../../utils/fileIngestion'
import {
  Plus,
  Play,
  Trash,
  BookOpen,
  Pencil,
  Folder,
  FolderPlus,
  Video,
  MusicNotes,
  ArrowLeft,
  UploadSimple,
  ClockCounterClockwise,
  VideoCamera,
  Image,
  SpeakerSimpleHigh,
  Repeat,
  Swatches,
  SquaresFour,
  Check,
  Warning,
  Link,
  MagnifyingGlass,
  Copy,
  ArrowsClockwise,
  FilePdf,
  Presentation,
  Star,
  Sliders,
  X
} from '@phosphor-icons/react'
import { useMediaStore, useSlideStore, usePresentationStore, useSettingsStore } from '../../stores'
import { useServiceFlowStore } from '../../stores/serviceFlowStore'
import { SlideInfo, MediaFolder, MediaInfo } from '../../../../shared/types'
import { parseAudioTopologyJson } from '../../../../shared/audioTopology'
import { toLocalFileUrl } from '../../../../shared/utils'
import { useToast } from '../ui/Toast'
import { Modal, Input, Button, Popover } from '../ui'
import { MediaTopologyAuditionPanel } from './MediaTopologyAuditionPanel'
import { filterSlideDecks } from '../../utils/filterSlideDecks'
import { parseSlideDeckContent } from '../../utils/parseSlideDeckContent'
import { createStarterNativeDeckContent } from '../../../../shared/slideDocuments'
import { convertSlideDeckToNative } from '../../documents/slideDeckDocumentConvert'
import { usePresentLive } from '../../live/usePresentLive'
import { VirtualGrid, getVirtualGridLayout, type CellComponentProps } from '../ui'
import { createThumbnailQueue } from '../../utils/thumbnailQueue'
import { MediaRecoveryModal } from './MediaRecoveryModal'
import { QuickAccessStrip } from './QuickAccessStrip'
import {
  makeSolidColorBackground,
  parseSolidColorBackground,
  SOLID_BLACK_BACKGROUND
} from './neatConfigs'
import { PANE_DENSITY_CLASS } from './paneDensity'
import { closeSlideDeckSessionsForResource } from '../../documents/slideDeckDocumentActions'
import { useKeyboardScope } from '../../keyboard/useKeyboardScope'
import { formatMediaDuration } from '../../../../shared/timeFormat'

const MEDIA_GRID_SCOPE_HANDLERS = {
  ArrowLeft: () => true,
  ArrowRight: () => true,
  Escape: () => true
} as const

const MEDIA_CARD_W = 168
const MEDIA_CARD_H = 130
const MEDIA_CARD_GAP = 12

function mediaResolutionBadge(
  mediaType: MediaInfo['mediaType'],
  width?: number | null,
  height?: number | null
): string | null {
  if (mediaType === 'audio') return null
  if (!width || !height || width <= 0 || height <= 0) return null
  if (width === 3840 && height === 2160) return '4K'
  if (width === 1920 && height === 1080) return '1080p'
  if (width === 1280 && height === 720) return '720p'
  return `${width}×${height}`
}

interface MediaItemsVirtualGridProps {
  items: MediaInfo[]
  width: number
  selectedIds: string[]
  missingIds: string[]
  getMediaThumbnail: (item: MediaInfo) => React.ReactNode
  onItemClick: (e: React.MouseEvent, item: MediaInfo, index: number, list: MediaInfo[]) => void
  onDoubleClickMedia?: (name: string) => void
  setSelectedIds: (ids: string[]) => void
  handleContextMenu: (
    e: React.MouseEvent,
    type: 'deck' | 'folder' | 'media',
    target: { deck?: SlideInfo; folder?: MediaFolder; media?: MediaInfo }
  ) => void
  setIsRecoveryOpen: (open: boolean) => void
}

interface MediaCellData {
  items: MediaInfo[]
  columnCount: number
  selectedIds: string[]
  missingIds: string[]
  getMediaThumbnail: (item: MediaInfo) => React.ReactNode
  onItemClick: MediaItemsVirtualGridProps['onItemClick']
  onDoubleClickMedia?: (name: string) => void
  setSelectedIds: (ids: string[]) => void
  handleContextMenu: MediaItemsVirtualGridProps['handleContextMenu']
  setIsRecoveryOpen: (open: boolean) => void
}

const MediaVirtualCell = function MediaVirtualCell({
  columnIndex,
  rowIndex,
  style,
  items,
  columnCount,
  selectedIds,
  missingIds,
  getMediaThumbnail,
  onItemClick,
  onDoubleClickMedia,
  setSelectedIds,
  handleContextMenu,
  setIsRecoveryOpen
}: CellComponentProps<MediaCellData>): React.ReactElement | null {
  const index = rowIndex * columnCount + columnIndex
  const item = items[index]
  if (!item) return null

  const isMissing = missingIds.includes(item.id)
  const isSelected = selectedIds.includes(item.id)
  const resTag = mediaResolutionBadge(item.mediaType, item.width, item.height)
  const showDuration = item.mediaType !== 'image' && item.duration != null && item.duration > 0

  return (
    <div style={style} className="p-[6px] box-border">
      <div
        onClick={(e) => onItemClick(e, item, index, items)}
        onDoubleClick={() => onDoubleClickMedia?.(item.filePath)}
        onContextMenu={(e) => {
          if (!selectedIds.includes(item.id)) {
            setSelectedIds([item.id])
          }
          handleContextMenu(e, 'media', { media: item })
        }}
        className={`w-full h-full bg-background border rounded-md p-xs flex flex-col gap-[5px] cursor-pointer transition-all duration-fast hover:shadow-sm group relative ${
          isSelected
            ? 'border-action-primary ring-2 ring-action-primary/50 bg-action-primary/5'
            : isMissing
              ? 'border-status-warning/60 bg-status-warning/5 hover:border-status-warning'
              : 'border-border-subtle hover:border-action-primary'
        }`}
        title={
          isMissing
            ? 'File missing from disk. Right click or click badge to relink.'
            : 'Click to preview background. Double click to go live. Shift/Ctrl+Click to multi-select. Right click for options.'
        }
      >
        <div className="flex items-center justify-center flex-1 bg-background-secondary rounded-sm overflow-hidden relative">
          {getMediaThumbnail(item)}
          {isSelected && (
            <div className="absolute top-[4px] left-[4px] bg-action-primary text-white p-[2px] rounded-full z-10 shadow-sm">
              <Check size={10} weight="bold" />
            </div>
          )}
          {isMissing && !isSelected && (
            <div
              onClick={(e) => {
                e.stopPropagation()
                setIsRecoveryOpen(true)
              }}
              className="absolute top-[4px] left-[4px] bg-status-warning text-black font-bold text-[8px] px-xs py-[1px] rounded flex items-center gap-3xs shadow-md z-10 hover:scale-105 transition-transform"
              title="File missing from disk. Click to recover."
            >
              <Warning size={10} weight="fill" />
              <span>Missing</span>
            </div>
          )}
          {resTag && (
            <span className="absolute top-[4px] right-[4px] bg-black/75 text-white text-[9px] font-mono px-[4px] py-[1px] rounded-sm leading-none z-10">
              {resTag}
            </span>
          )}
          {showDuration && (
            <span className="absolute bottom-[3px] right-[4px] bg-black/75 text-white text-[9px] font-mono px-[4px] py-[1px] rounded-sm leading-none">
              {formatMediaDuration(item.duration!)}
            </span>
          )}
        </div>
        <div className="text-[10px] font-semibold text-text-secondary truncate text-center leading-tight py-[2px]">
          {item.title}
        </div>
      </div>
    </div>
  )
}

const MediaItemsVirtualGrid: React.FC<MediaItemsVirtualGridProps> = ({
  items,
  width,
  selectedIds,
  missingIds,
  getMediaThumbnail,
  onItemClick,
  onDoubleClickMedia,
  setSelectedIds,
  handleContextMenu,
  setIsRecoveryOpen
}) => {
  const { columnCount, rowCount, cellStride } = getVirtualGridLayout(
    items.length,
    width,
    MEDIA_CARD_W,
    MEDIA_CARD_GAP
  )

  const cellProps = useMemo<MediaCellData>(
    () => ({
      items,
      columnCount,
      selectedIds,
      missingIds,
      getMediaThumbnail,
      onItemClick,
      onDoubleClickMedia,
      setSelectedIds,
      handleContextMenu,
      setIsRecoveryOpen
    }),
    [
      items,
      columnCount,
      selectedIds,
      missingIds,
      getMediaThumbnail,
      onItemClick,
      onDoubleClickMedia,
      setSelectedIds,
      handleContextMenu,
      setIsRecoveryOpen
    ]
  )

  return (
    <VirtualGrid
      columnCount={columnCount}
      rowCount={rowCount}
      columnWidth={cellStride}
      rowHeight={MEDIA_CARD_H + MEDIA_CARD_GAP}
      cellProps={cellProps}
      cellComponent={MediaVirtualCell}
      defaultWidth={width || 400}
    />
  )
}

export interface MediaSelectOptions {
  /** Background Media / loops should only replace Output Preview BG */
  asBackground?: boolean
  mediaType?: MediaInfo['mediaType']
  title?: string
}

export interface MediaBrowserProps {
  onSelectMedia: (selection: string, options?: MediaSelectOptions) => void
  onDoubleClickMedia?: (name: string) => void
  onAddMediaToFlow?: (media: MediaInfo) => void
  onPreviewSlideDeck?: (deck: SlideInfo) => void
  onAddSlideDeckToFlow?: (deck: SlideInfo) => void
  onEditSlideDeck?: (deck: SlideInfo) => void
  onConvertToNative?: (deck: SlideInfo) => void
}

export const MediaBrowser: React.FC<MediaBrowserProps> = ({
  onSelectMedia,
  onDoubleClickMedia,
  onAddMediaToFlow,
  onPreviewSlideDeck,
  onAddSlideDeckToFlow,
  onEditSlideDeck,
  onConvertToNative
}) => {
  const {
    activeCategory,
    setActiveCategory,
    currentFolderId,
    folders,
    mediaList,
    recentUploads,
    breadcrumbs,
    loading,
    selectedIds,
    setSelectedIds,
    clearSelection,
    navigateToFolder,
    navigateUp,
    createFolder,
    deleteFolder,
    renameFolder,
    importFiles,
    importFromPaths,
    deleteItem,
    renameItem,
    reprocessMetadata,
    previewBackgroundMedia,
    recentUsed,
    mostUsed,
    favoriteMedia,
    fetchUsageLists,
    toggleFavorite,
    logUsage,
    fetchCategoryContents
  } = useMediaStore()
  const { presentGeneratedSlides, presentMediaBackgroundOnly } = usePresentLive()

  const selectedMediaItem = useMemo(() => {
    if (selectedIds.length !== 1) return null
    const id = selectedIds[0]
    return mediaList.find((m) => m.id === id) || recentUploads.find((m) => m.id === id) || null
  }, [selectedIds, mediaList, recentUploads])

  const selectedMediaTopology = useMemo(
    () => parseAudioTopologyJson(selectedMediaItem?.audioTopologyJson),
    [selectedMediaItem?.audioTopologyJson]
  )
  const advancedMode = useSettingsStore((s) => s.advancedMode)
  const [audioChannelsItemId, setAudioChannelsItemId] = useState<string | null>(null)
  const isAudioChannelsOpen = Boolean(
    selectedMediaItem && audioChannelsItemId === selectedMediaItem.id
  )
  const canShowAudioChannels = Boolean(
    selectedMediaItem &&
    (selectedMediaItem.mediaType === 'audio' ||
      selectedMediaItem.mediaType === 'video' ||
      selectedMediaTopology) &&
    (advancedMode || (selectedMediaTopology && selectedMediaTopology.channelCount > 2))
  )

  const [customSolidColor, setCustomSolidColor] = useState(() => {
    const fromPreview = parseSolidColorBackground(previewBackgroundMedia)
    return fromPreview && previewBackgroundMedia !== SOLID_BLACK_BACKGROUND
      ? fromPreview
      : '#1e293b'
  })

  const {
    slidesList,
    categoryFilter,
    searchQuery,
    setCategoryFilter,
    setSearchQuery,
    cloneSlideDeck,
    fetchSlides,
    createSlideDeck,
    deleteSlideDeck,
    recentUsed: recentDecks,
    mostUsed: mostUsedDecks,
    favoriteSlides,
    toggleFavorite: toggleSlideFavorite,
    logUsage: logSlideUsage
  } = useSlideStore()
  const { setTransientPreviewSlides, setActiveSlideId } = usePresentationStore()
  const { toast, updateToast } = useToast()
  const mediaGridScope = useKeyboardScope('media-grid', MEDIA_GRID_SCOPE_HANDLERS)

  // Drag and drop state
  const [isDraggingOver, setIsDraggingOver] = useState(false)

  // Modals / Dialogs overlay state
  const [modalState, setModalState] = useState<{
    type: 'createFolder' | 'createDeck' | 'renameFolder' | 'renameItem' | null
    id?: string // folder or item ID for renaming
    defaultValue?: string
    value: string
  }>({ type: null, value: '' })

  // Context Menu State
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    visible: boolean
    type: 'deck' | 'folder' | 'media'
    deck?: SlideInfo
    folder?: MediaFolder
    media?: MediaInfo
  } | null>(null)

  // Missing media file recovery state
  const [missingIds, setMissingIds] = useState<string[]>([])
  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false)

  // VRS-066: capped concurrent on-demand thumbnail generation for visible rows
  const thumbRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const ensureThumbnailQueueRef = useRef<ReturnType<typeof createThumbnailQueue> | null>(null)
  const attemptedThumbIdsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    const queue = createThumbnailQueue({
      concurrency: 2,
      maxQueueDepth: 64,
      process: async (id: string) => {
        attemptedThumbIdsRef.current.add(id)
        await reprocessMetadata(id)
        if (thumbRefreshTimer.current) clearTimeout(thumbRefreshTimer.current)
        thumbRefreshTimer.current = setTimeout(() => {
          const { activeCategory: cat, fetchCategoryContents } = useMediaStore.getState()
          if (cat !== 'slides' && cat !== 'recent' && cat !== 'themes') {
            void fetchCategoryContents()
          }
        }, 400)
      }
    })
    ensureThumbnailQueueRef.current = queue
    return () => {
      queue.clear()
      ensureThumbnailQueueRef.current = null
      if (thumbRefreshTimer.current) clearTimeout(thumbRefreshTimer.current)
    }
  }, [reprocessMetadata])

  const deleteMediaAndClearQueue = useCallback(
    async (id: string) => {
      attemptedThumbIdsRef.current.delete(id)
      ensureThumbnailQueueRef.current?.cancel(id)
      await deleteItem(id)
    },
    [deleteItem]
  )

  const [mediaGridWidth, setMediaGridWidth] = useState(0)
  const mediaGridHostRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = mediaGridHostRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0
      setMediaGridWidth(w)
    })
    ro.observe(el)
    setMediaGridWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [activeCategory, loading])

  const checkMissingFiles = useCallback(async () => {
    try {
      const res = await window.api.media.checkMissing()
      if (res.success && res.data) {
        setMissingIds(res.data.missingIds)
      }
    } catch (e) {
      console.error('Failed to check missing files:', e)
    }
  }, [])

  useEffect(() => {
    let isMounted = true
    window.api.media.checkMissing().then((res) => {
      if (isMounted && res.success && res.data) {
        setMissingIds(res.data.missingIds)
      }
    })
    return () => {
      isMounted = false
    }
  }, [mediaList, recentUploads])

  useEffect(() => {
    void fetchUsageLists()
  }, [fetchUsageLists])

  // VRS-066: do NOT storm reprocessMissingThumbnails on mount — on-demand below.

  const handleRelinkItem = async (id: string, newPath: string): Promise<void> => {
    const beforeState = useMediaStore.getState()
    const oldPath =
      beforeState.mediaList.find((m) => m.id === id)?.filePath ??
      beforeState.recentUploads.find((m) => m.id === id)?.filePath ??
      beforeState.recentUsed.find((m) => m.id === id)?.filePath ??
      beforeState.mostUsed.find((m) => m.id === id)?.filePath ??
      beforeState.favoriteMedia.find((m) => m.id === id)?.filePath ??
      useServiceFlowStore.getState().items.find((i) => i.libraryMediaId === id)?.filePath ??
      null
    const res = await window.api.media.relinkItem(id, newPath)
    if (res.success) {
      const { reconcileAgendaMediaRelink } = await import('../../agenda/reconcileAgendaWithLibrary')
      reconcileAgendaMediaRelink([{ id, oldPath, newPath }])
      toast('Successfully relinked media file', 'success')
      await checkMissingFiles()
      void fetchUsageLists()
      const { activeCategory: cat, fetchCategoryContents } = useMediaStore.getState()
      if (cat !== 'slides' && cat !== 'recent' && cat !== 'themes') {
        fetchCategoryContents()
      }
    } else {
      toast(
        res.error?.message || 'Failed to relink file. Use Recover Missing to browse again.',
        'danger'
      )
    }
  }

  const handleAutoRelinkFolder = async (): Promise<number> => {
    const beforeState = useMediaStore.getState()
    const { buildMediaSnapshotMap, reconcileAgendaMediaRelink } =
      await import('../../agenda/reconcileAgendaWithLibrary')
    const prevPaths = buildMediaSnapshotMap([
      beforeState.mediaList,
      beforeState.recentUploads,
      beforeState.recentUsed,
      beforeState.mostUsed,
      beforeState.favoriteMedia
    ])
    const res = await window.api.media.autoRelinkFolder()
    if (res.success && res.data) {
      await checkMissingFiles()
      void fetchUsageLists()
      const { activeCategory: cat, fetchCategoryContents } = useMediaStore.getState()
      if (cat !== 'slides' && cat !== 'recent' && cat !== 'themes') {
        await fetchCategoryContents()
      }
      if (res.data.relinkedItems && res.data.relinkedItems.length > 0) {
        reconcileAgendaMediaRelink(res.data.relinkedItems)
      } else {
        const afterState = useMediaStore.getState()
        const nextPaths = buildMediaSnapshotMap([
          afterState.mediaList,
          afterState.recentUploads,
          afterState.recentUsed,
          afterState.mostUsed,
          afterState.favoriteMedia
        ])
        const relinks: Array<{ id: string; oldPath: string | null; newPath: string }> = []
        for (const [id, newPath] of nextPaths) {
          const oldPath = prevPaths.get(id) ?? null
          if (oldPath !== newPath) {
            relinks.push({ id, oldPath, newPath })
          }
        }
        if (relinks.length > 0) {
          reconcileAgendaMediaRelink(relinks)
        }
      }
      return res.data.relinkedCount
    }
    return 0
  }

  // Load slides or contents when category changes
  useEffect(() => {
    if (activeCategory === 'slides') {
      fetchSlides()
    }
  }, [activeCategory, fetchSlides])

  useEffect(() => {
    const handleCloseMenu = (): void => {
      if (contextMenu) setContextMenu(null)
    }
    window.addEventListener('click', handleCloseMenu)
    return () => window.removeEventListener('click', handleCloseMenu)
  }, [contextMenu])

  const handleContextMenu = (
    e: React.MouseEvent,
    type: 'deck' | 'folder' | 'media',
    target: { deck?: SlideInfo; folder?: MediaFolder; media?: MediaInfo }
  ): void => {
    e.preventDefault()

    // Estimate menu heights to calculate safe viewport offsets
    let menuHeight = 160
    if (type === 'folder') menuHeight = 80
    if (type === 'media') menuHeight = 130
    const menuWidth = 180

    let x = e.clientX
    let y = e.clientY

    // Open upwards if near bottom of screen
    if (y + menuHeight > window.innerHeight) {
      y = Math.max(10, e.clientY - menuHeight)
    }

    // Open leftwards if near right side of screen
    if (x + menuWidth > window.innerWidth) {
      x = Math.max(10, e.clientX - menuWidth)
    }

    setContextMenu({
      x,
      y,
      visible: true,
      type,
      ...target
    })
  }

  const handleCreateNewDeck = (): void => {
    setModalState({ type: 'createDeck', value: '' })
  }

  const handleImportPowerPoint = async (): Promise<void> => {
    const toastId = toast('Importing PowerPoint presentation…', 'info', 0)
    try {
      const res = await window.api.slides.importPowerPoint()
      if (!res.success || !res.data) {
        const canceled = !res.error?.message || res.error.message === 'Selection canceled'
        updateToast(toastId, {
          message: canceled
            ? 'PowerPoint import canceled'
            : `Import failed: ${res.error?.message}. Retry Import PowerPoint or check the file.`,
          type: canceled ? 'info' : 'danger',
          duration: canceled ? 2500 : undefined
        })
        return
      }

      const { describePptxVisualSource, mergePdfPagesWithTextHints } =
        await import('@shared/pptxImportLabels')

      if (res.data.pendingPdfPath) {
        updateToast(toastId, {
          message: 'Rasterizing LibreOffice PDF…',
          type: 'info',
          duration: 0
        })
        const bufferRes = await window.api.fs.readFileBuffer(res.data.pendingPdfPath)
        if (!bufferRes.success || !bufferRes.data) {
          updateToast(toastId, {
            message: 'Failed to read LibreOffice PDF for rasterization',
            type: 'danger'
          })
          return
        }
        const { rasterizePdfBuffer } = await import('../../utils/pdfImport')
        const pagesData = mergePdfPagesWithTextHints(
          await rasterizePdfBuffer(bufferRes.data),
          res.data.slides
        )
        const complete = await window.api.slides.completePptxFromPdfPages(
          res.data.title,
          pagesData,
          'libreoffice'
        )
        if (!complete.success || !complete.data) {
          updateToast(toastId, {
            message: complete.error?.message || 'Failed to finish LibreOffice PPTX import',
            type: 'danger'
          })
          return
        }
        updateToast(toastId, {
          message: `Imported "${complete.data.title}" via LibreOffice (${pagesData.length} slides)`,
          type: 'success',
          duration: 4000
        })
        fetchSlides()
        return
      }

      if (res.data.deck) {
        const via = describePptxVisualSource(res.data.visualSource)
        const textOnlyNote =
          res.data.visualSource === 'text-only' ? ' — visuals unavailable, text only' : ''
        updateToast(toastId, {
          message: `Imported "${res.data.deck.title}" via ${via}${textOnlyNote}`,
          type: res.data.visualSource === 'text-only' ? 'info' : 'success',
          duration: 4000
        })
        fetchSlides()
        return
      }

      updateToast(toastId, {
        message: 'Import produced no slide deck',
        type: 'danger'
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      updateToast(toastId, {
        message: `Import failed: ${message}. Retry Import PowerPoint or check the file.`,
        type: 'danger'
      })
    }
  }

  const handleImportOdp = async (): Promise<void> => {
    try {
      const res = await window.api.slides.importOdp()
      if (res.success && res.data) {
        toast(`Imported presentation "${res.data.title}"`, 'success')
        fetchSlides()
      } else if (res.error && res.error.message !== 'Selection canceled') {
        toast(
          `Import failed: ${res.error.message}. Retry import or try a different file.`,
          'danger'
        )
      }
    } catch (e: unknown) {
      console.error(e)
      toast(
        `Import failed: ${e instanceof Error ? e.message : String(e)}. Retry import or try a different file.`,
        'danger'
      )
    }
  }

  const handleImportPdf = async (): Promise<void> => {
    const toastId = toast('Reading PDF file…', 'info', 0)
    try {
      const selectRes = await window.api.fs.selectFile([
        { name: 'PDF Documents', extensions: ['pdf'] }
      ])
      if (!selectRes.success || !selectRes.data) {
        updateToast(toastId, { message: 'PDF import canceled', type: 'info', duration: 2500 })
        return
      }

      const filePath = selectRes.data
      const title =
        filePath
          .split(/[\\/]/)
          .pop()
          ?.replace(/\.pdf$/i, '') || 'Imported PDF'

      const bufferRes = await window.api.fs.readFileBuffer(filePath)
      if (!bufferRes.success || !bufferRes.data) {
        updateToast(toastId, {
          message: 'Failed to read PDF file buffer. Retry import or pick another PDF.',
          type: 'danger'
        })
        return
      }

      updateToast(toastId, { message: 'Converting PDF pages to images…', type: 'info' })
      const { rasterizePdfBuffer } = await import('../../utils/pdfImport')
      const pagesData = await rasterizePdfBuffer(bufferRes.data)

      updateToast(toastId, { message: 'Saving imported pages…', type: 'info' })
      const saveRes = await window.api.slides.saveImportedPdf(title, pagesData)
      if (saveRes.success && saveRes.data) {
        updateToast(toastId, {
          message: `Imported PDF "${title}" with ${pagesData.length} pages`,
          type: 'success',
          duration: 4000
        })
        fetchSlides()
      } else {
        updateToast(toastId, {
          message: `Failed to save PDF slides: ${saveRes.error?.message || 'Unknown error'}. Retry import or free disk space.`,
          type: 'danger'
        })
      }
    } catch (e: unknown) {
      console.error(e)
      updateToast(toastId, {
        message: `PDF Import failed: ${e instanceof Error ? e.message : String(e)}. Retry import or try another file.`,
        type: 'danger'
      })
    }
  }

  const getImportType = (deck: SlideInfo): string => {
    if (!deck.content) return ''
    try {
      const data = JSON.parse(deck.content)
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        if (data.importType) return String(data.importType)
        if (data.type === 'powerpoint') return 'pptx'
      }
    } catch {
      // ignore
    }
    return ''
  }

  const isImportedDeck = (deck: SlideInfo): boolean => {
    if (!deck.content) return false
    try {
      const data = JSON.parse(deck.content)
      return (
        data &&
        typeof data === 'object' &&
        !Array.isArray(data) &&
        (data.type === 'powerpoint' || Boolean(data.importType))
      )
    } catch {
      return false
    }
  }

  const isPdfDeck = (deck: SlideInfo): boolean => getImportType(deck) === 'pdf'

  const handleContextAction = async (
    action:
      | 'add'
      | 'present'
      | 'preview'
      | 'delete'
      | 'edit'
      | 'clone'
      | 'rename'
      | 'reprocess'
      | 'relink'
      | 'toggle-loop'
      | 'toggle-preload'
      | 'convertToNative',
    target: { deck?: SlideInfo; folder?: MediaFolder; media?: MediaInfo }
  ): Promise<void> => {
    if (contextMenu?.type === 'deck' && target.deck) {
      const deck = target.deck
      if (action === 'delete') {
        if (window.confirm(`Are you sure you want to delete "${deck.title}"?`)) {
          await deleteSlideDeck(deck.id)
          closeSlideDeckSessionsForResource(deck.id)
          toast(`Deleted slide deck "${deck.title}"`, 'success')
        }
        return
      }

      if (action === 'convertToNative') {
        if (onConvertToNative) {
          onConvertToNative(deck)
          return
        }
        if (
          window.confirm(
            `This slide deck will be converted into a native VersAI slide deck. Slide visuals are kept as backgrounds so you can edit text. Continue?`
          )
        ) {
          await convertSlideDeckToNative(deck, { toast })
        }
        return
      }

      if (action === 'clone') {
        await cloneSlideDeck(deck.id)
        toast(`Cloned slide deck "${deck.title}"`, 'success')
        return
      }

      const parsedSlides = parseSlideDeckContent(deck.content, {
        readLoop: false,
        emptyFallback: { id: `${deck.id}-1`, text: deck.title }
      }).slides

      if (action === 'preview') {
        void logSlideUsage(deck.id)
        onPreviewSlideDeck?.(deck)
      } else if (action === 'edit') {
        onEditSlideDeck?.(deck)
      } else if (action === 'add') {
        void logSlideUsage(deck.id)
        onAddSlideDeckToFlow?.(deck)
      } else if (action === 'present') {
        void logSlideUsage(deck.id)
        if (onPreviewSlideDeck) {
          onPreviewSlideDeck(deck)
        } else {
          setTransientPreviewSlides(parsedSlides)
          setActiveSlideId(parsedSlides[0].id)
        }
        presentGeneratedSlides(parsedSlides)
        toast(`Presenting ${deck.title} live`, 'success')
      }
    } else if (contextMenu?.type === 'folder' && target.folder) {
      const folder = target.folder
      if (action === 'delete') {
        if (
          window.confirm(
            `Are you sure you want to delete "${folder.name}" and all its contents recursively?`
          )
        ) {
          await deleteFolder(folder.id)
          toast(`Deleted folder "${folder.name}"`, 'success')
        }
      } else if (action === 'rename') {
        setModalState({
          type: 'renameFolder',
          id: folder.id,
          defaultValue: folder.name,
          value: folder.name
        })
      }
    } else if (contextMenu?.type === 'media' && target.media) {
      const media = target.media
      if (action === 'delete') {
        if (window.confirm(`Are you sure you want to delete "${media.title}"?`)) {
          await deleteMediaAndClearQueue(media.id)
          toast(`Deleted media file "${media.title}"`, 'success')
        }
      } else if (action === 'rename') {
        setModalState({
          type: 'renameItem',
          id: media.id,
          defaultValue: media.title,
          value: media.title
        })
      } else if (action === 'present') {
        presentMediaBackgroundOnly(media.filePath)
        toast(`Presenting ${media.title} live`, 'success')
      } else if (action === 'add') {
        onAddMediaToFlow?.(media)
        toast(`Added "${media.title}" to Agenda`, 'success')
      } else if (action === 'reprocess') {
        toast(`Reprocessing metadata for "${media.title}"…`, 'info')
        await reprocessMetadata(media.id)
        toast(`Metadata updated for "${media.title}"`, 'success')
      } else if (action === 'relink') {
        const ext = media.filePath.split('.').pop() || '*'
        const res = await window.api.fs.selectFile([
          {
            name: `${media.mediaType.toUpperCase()} File`,
            extensions: [ext, 'png', 'jpg', 'mp4', 'mov', 'mp3', 'wav']
          }
        ])
        if (res.success && res.data) {
          await handleRelinkItem(media.id, res.data)
        }
      } else if (action === 'toggle-loop') {
        const currentLoop = media.loop !== null ? !!media.loop : true
        const nextLoop = !currentLoop
        const preloadVal = media.preload || 'auto'
        await useMediaStore.getState().updateOptions(media.id, nextLoop, preloadVal)
        toast(`Loop ${nextLoop ? 'enabled' : 'disabled'} for "${media.title}"`, 'success')
      } else if (action === 'toggle-preload') {
        const currentPreload = media.preload !== 'none'
        const nextPreload = currentPreload ? 'none' : 'auto'
        const loopVal = media.loop !== null ? !!media.loop : true
        await useMediaStore.getState().updateOptions(media.id, loopVal, nextPreload)
        toast(
          `Preloading ${nextPreload === 'auto' ? 'enabled' : 'disabled'} for "${media.mediaType === 'audio' ? 'audio' : 'video'}"`,
          'success'
        )
      }
    }
  }

  const handleModalSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!modalState.value.trim()) return

    if (modalState.type === 'createFolder') {
      await createFolder(modalState.value.trim())
      toast(`Created folder "${modalState.value.trim()}"`, 'success')
    } else if (modalState.type === 'createDeck') {
      const title = modalState.value.trim()
      const content = createStarterNativeDeckContent({ title, loop: true })
      await createSlideDeck(title, content)
      toast(`Created slide deck "${title}"`, 'success')
    } else if (modalState.type === 'renameFolder' && modalState.id) {
      await renameFolder(modalState.id, modalState.value.trim())
      toast(`Renamed folder to "${modalState.value.trim()}"`, 'success')
    } else if (modalState.type === 'renameItem' && modalState.id) {
      await renameItem(modalState.id, modalState.value.trim())
      toast(`Renamed file to "${modalState.value.trim()}"`, 'success')
    }

    setModalState({ type: null, value: '' })
  }

  const handleImportTrigger = async (): Promise<void> => {
    await importFiles({ toast, updateToast })
  }

  // System background loops + solid built-ins (Background Media root)
  const systemLoops = [
    { id: 'builtin-black', name: SOLID_BLACK_BACKGROUND, thumbnail: '⬛', kind: 'black' as const },
    { id: 'builtin-color', name: 'Custom Color', thumbnail: '🎨', kind: 'color' as const },
    { id: 'loop1', name: 'Ambient Purple Motion', thumbnail: '🟣', kind: 'neat' as const },
    { id: 'loop2', name: 'Ethereal Cloud Slow', thumbnail: '☁️', kind: 'neat' as const },
    { id: 'loop3', name: 'Golden Particle Spark', thumbnail: '✨', kind: 'neat' as const },
    { id: 'loop4', name: 'Midnight Deep Blue Wave', thumbnail: '🌊', kind: 'neat' as const }
  ]

  const isBuiltInSelected = (item: (typeof systemLoops)[number]): boolean => {
    if (selectedIds.includes(item.id)) return true
    if (item.kind === 'black') return previewBackgroundMedia === SOLID_BLACK_BACKGROUND
    if (item.kind === 'color') {
      return (
        previewBackgroundMedia.startsWith('color:') &&
        parseSolidColorBackground(previewBackgroundMedia) !== null
      )
    }
    return previewBackgroundMedia === item.name
  }

  const selectBuiltInBackground = (item: (typeof systemLoops)[number], color?: string): void => {
    setSelectedIds([item.id])
    if (item.kind === 'black') {
      onSelectMedia(SOLID_BLACK_BACKGROUND, {
        asBackground: true,
        title: SOLID_BLACK_BACKGROUND
      })
      return
    }
    if (item.kind === 'color') {
      const hex = color || customSolidColor
      setCustomSolidColor(hex)
      onSelectMedia(makeSolidColorBackground(hex), {
        asBackground: true,
        title: 'Custom Color'
      })
      return
    }
    onSelectMedia(item.name, { asBackground: true, title: item.name })
  }

  const mediaItems = {
    themes: [
      { id: 'theme1', name: 'Modern Minimal Sans', thumbnail: '🔤' },
      { id: 'theme2', name: 'Bold Worship Drop', thumbnail: '📰' },
      { id: 'theme3', name: 'Classic Serif Bordered', thumbnail: '📖' }
    ]
  }

  const getMediaThumbnail = (item: MediaInfo): React.ReactNode => {
    const isImagePath = /\.(png|jpg|jpeg|gif|webp|bmp)$/i.test(item.filePath)

    if (isImagePath) {
      return (
        <img
          src={toLocalFileUrl(item.filePath)}
          alt={item.title}
          className="h-full w-full object-cover rounded-sm pointer-events-none"
        />
      )
    }

    // Video/background: use extracted thumbnail if available, else icon
    if (item.mediaType === 'video' || item.mediaType === 'background') {
      if (item.thumbnailPath) {
        return (
          <img
            src={toLocalFileUrl(item.thumbnailPath)}
            alt={item.title}
            className="h-full w-full object-cover rounded-sm pointer-events-none"
          />
        )
      }
      // On-demand thumb generation when a visible row lacks a thumbnail (capped queue)
      if (!attemptedThumbIdsRef.current.has(item.id)) {
        queueMicrotask(() => ensureThumbnailQueueRef.current?.enqueue(item.id))
      }
      return <Video size={20} className="text-action-primary" />
    }
    if (item.mediaType === 'image') {
      return (
        <img
          src={toLocalFileUrl(item.filePath)}
          alt={item.title}
          className="h-full w-full object-cover rounded-sm pointer-events-none"
        />
      )
    }
    if (item.mediaType === 'audio') return <MusicNotes size={20} className="text-[#3b82f6]" />
    return <span>🎥</span>
  }

  const handleDragOver = (e: React.DragEvent): void => {
    if (!isExternalFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    if (!isDraggingOver) setIsDraggingOver(true)
  }

  const handleDragLeave = (e: React.DragEvent): void => {
    if (!isDraggingOver) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDraggingOver(false)
    }
  }

  const handleDrop = async (e: React.DragEvent): Promise<void> => {
    if (!isExternalFileDrag(e.dataTransfer)) return
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingOver(false)
    const { hasFiles, filePaths } = extractDroppedFilePaths(e.dataTransfer)
    if (!hasFiles) return
    if (filePaths.length > 0) {
      await importFromPaths(filePaths, { toast, updateToast })
    } else {
      toast('Could not resolve dropped file paths. Try Import File instead.', 'warning')
    }
  }

  const handleItemClick = (
    e: React.MouseEvent,
    item: MediaInfo,
    index: number,
    itemsList: MediaInfo[]
  ): void => {
    if (e.ctrlKey || e.metaKey) {
      if (selectedIds.includes(item.id)) {
        setSelectedIds(selectedIds.filter((id) => id !== item.id))
      } else {
        setSelectedIds([...selectedIds, item.id])
      }
    } else if (e.shiftKey && selectedIds.length > 0) {
      const lastSelectedId = selectedIds[selectedIds.length - 1]
      const lastIdx = itemsList.findIndex((i) => i.id === lastSelectedId)
      const start = Math.min(lastIdx !== -1 ? lastIdx : 0, index)
      const end = Math.max(lastIdx !== -1 ? lastIdx : 0, index)
      const rangeIds = itemsList.slice(start, end + 1).map((i) => i.id)
      setSelectedIds(Array.from(new Set([...selectedIds, ...rangeIds])))
    } else {
      setSelectedIds([item.id])
      void logUsage(item.id)
      const asBackground = activeCategory === 'loops' || item.mediaType === 'background'
      onSelectMedia(item.filePath, {
        asBackground,
        mediaType: item.mediaType,
        title: item.title
      })
    }
  }

  const isMediaCategory =
    activeCategory === 'loops' ||
    activeCategory === 'videos' ||
    activeCategory === 'images' ||
    activeCategory === 'audio'

  const TABS: {
    id: 'recent' | 'loops' | 'videos' | 'images' | 'audio' | 'themes' | 'slides'
    label: string
    Icon: React.ElementType
  }[] = [
    { id: 'recent', label: 'Recent', Icon: ClockCounterClockwise },
    { id: 'loops', label: 'Background Media', Icon: Repeat },
    { id: 'videos', label: 'Videos', Icon: VideoCamera },
    { id: 'images', label: 'Images', Icon: Image },
    { id: 'audio', label: 'Audio', Icon: SpeakerSimpleHigh },
    { id: 'themes', label: 'Themes', Icon: Swatches },
    { id: 'slides', label: 'Slides', Icon: SquaresFour }
  ]

  return (
    <div
      {...mediaGridScope}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="@container flex flex-col h-full min-h-0 min-w-0 bg-background-elevated select-none relative"
    >
      {/* Drag & Drop Visual Overlay */}
      {isDraggingOver && (
        <div className="absolute inset-0 z-40 bg-action-primary/20 backdrop-blur-xs border-2 border-dashed border-action-primary rounded-lg flex flex-col items-center justify-center text-action-primary pointer-events-none animate-fadeIn">
          <UploadSimple size={48} weight="bold" className="animate-bounce" />
          <span className="text-sm font-bold mt-sm">Drop Media Files Here</span>
          <span className="text-xs text-text-secondary mt-1">
            Import directly into VersAI Media Library
          </span>
        </div>
      )}

      {/* Multi-Selection Action Toolbar */}
      {selectedIds.length > 1 && (
        <div className="px-md py-xs bg-action-primary/10 border-b border-action-primary/20 flex items-center justify-between text-xs font-semibold text-action-primary select-none z-10">
          <span>{selectedIds.length} items selected</span>
          <div className="flex items-center gap-xs">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                const idsToDelete = [...selectedIds]
                clearSelection()
                for (const id of idsToDelete) {
                  await deleteMediaAndClearQueue(id)
                }
                toast(`Deleted ${idsToDelete.length} items`, 'info')
              }}
              className="h-auto min-h-0 [&_svg]:size-[unset] px-xs py-[2px] bg-status-danger/20 hover:bg-status-danger/30 text-status-danger rounded border border-status-danger/40 text-[10px] flex items-center gap-1 cursor-pointer"
            >
              <Trash size={11} weight="bold" />
              <span>Delete Selected</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearSelection}
              className="h-auto min-h-0 [&_svg]:size-[unset] px-xs py-[2px] bg-background hover:bg-background-secondary text-text-muted rounded border border-border-subtle text-[10px] cursor-pointer"
            >
              Clear Selection
            </Button>
          </div>
        </div>
      )}

      {/* Bar 1: Categories tab bar (left) + folder/import & Audio Channels actions (right) */}
      <div className="px-sm border-b border-border-subtle bg-background-secondary/20 flex flex-wrap items-center justify-between gap-x-xs gap-y-3xs shrink-0">
        <div className="flex basis-full flex-wrap items-center gap-1 min-w-0 @[800px]:basis-auto @[800px]:flex-1">
          {TABS.map(({ id, label, Icon }) => (
            <Button
              key={id}
              type="button"
              variant="ghost"
              size="sm"
              title={label}
              aria-label={label}
              aria-pressed={activeCategory === id}
              onClick={() => setActiveCategory(id)}
              className={`h-auto min-h-0 [&_svg]:size-[unset] flex items-center gap-[5px] px-xs py-[5px] text-[11px] font-semibold whitespace-nowrap cursor-pointer border-0 bg-transparent transition-colors duration-fast relative shrink-0 ${
                activeCategory === id
                  ? 'text-action-primary'
                  : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              <Icon size={13} weight={activeCategory === id ? 'fill' : 'regular'} />
              <span className={PANE_DENSITY_CLASS.labelVisible}>{label}</span>
              {activeCategory === id && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-action-primary rounded-t-full" />
              )}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2xs flex-wrap min-w-0">
          {isMediaCategory && (
            <>
              {breadcrumbs.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={navigateUp}
                  className="h-auto min-h-0 [&_svg]:size-[unset] p-1 rounded bg-background hover:bg-background-secondary text-text-secondary border border-border-subtle cursor-pointer flex items-center justify-center"
                  title="Go up one folder"
                  aria-label="Go up one folder"
                >
                  <ArrowLeft size={11} weight="bold" />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={currentFolderId === null}
                onClick={() => navigateToFolder(null, 'Root')}
                className="h-auto min-h-0 [&_svg]:size-[unset] px-xs py-[3px] rounded bg-background hover:bg-background-secondary text-text-secondary border border-border-subtle cursor-pointer disabled:cursor-default flex items-center gap-1 text-[10px] font-bold disabled:opacity-45"
                title={
                  currentFolderId
                    ? `Back to Root (current: ${breadcrumbs[breadcrumbs.length - 1]?.name ?? 'Folder'})`
                    : 'At Root folder'
                }
                aria-label="Root"
              >
                <Folder size={12} />
                <span className={PANE_DENSITY_CLASS.labelVisible}>Root</span>
              </Button>
              {breadcrumbs.length > 1 && (
                <span
                  data-testid="media-current-folder"
                  className="text-[10px] font-medium text-text-muted truncate max-w-[110px]"
                  title={breadcrumbs.map((b) => b.name).join(' / ')}
                >
                  / {breadcrumbs[breadcrumbs.length - 1]?.name}
                </span>
              )}
              {missingIds.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsRecoveryOpen(true)}
                  className="h-auto min-h-0 [&_svg]:size-[unset] px-xs py-[3px] rounded bg-status-warning/15 hover:bg-status-warning/25 text-status-warning border border-status-warning/40 cursor-pointer flex items-center gap-1 text-[10px] font-bold transition-colors select-none"
                  title="Recover missing media files"
                  aria-label={`Missing (${missingIds.length})`}
                >
                  <Warning size={12} weight="fill" />
                  <span className={PANE_DENSITY_CLASS.labelVisible}>
                    Missing ({missingIds.length})
                  </span>
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setModalState({ type: 'createFolder', value: '' })}
                className="h-auto min-h-0 [&_svg]:size-[unset] px-xs py-[3px] rounded bg-background hover:bg-background-secondary text-text-secondary border border-border-subtle cursor-pointer flex items-center gap-1 text-[10px] font-bold"
                title="Create new folder"
                aria-label="New Folder"
              >
                <FolderPlus size={12} />
                <span className={PANE_DENSITY_CLASS.labelVisible}>New Folder</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleImportTrigger}
                className="h-auto min-h-0 [&_svg]:size-[unset] px-xs py-[3px] rounded bg-action-primary hover:bg-action-primary-hover text-white border-0 cursor-pointer flex items-center gap-1 text-[10px] font-bold shadow-sm"
                title="Import media file"
                aria-label="Import File"
              >
                <UploadSimple size={12} weight="bold" />
                <span className={PANE_DENSITY_CLASS.labelVisible}>Import File</span>
              </Button>
            </>
          )}

          {canShowAudioChannels && selectedMediaItem && (
            <Popover
              isOpen={isAudioChannelsOpen}
              onClose={() => setAudioChannelsItemId(null)}
              align="right"
              aria-label="Audio Channels"
              contentClassName="w-[min(340px,calc(100vw-2rem))] max-h-[60vh] overflow-y-auto z-50"
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    setAudioChannelsItemId(isAudioChannelsOpen ? null : selectedMediaItem.id)
                  }
                  aria-label="Audio Channels"
                  aria-expanded={isAudioChannelsOpen}
                  data-testid="media-audio-channels-button"
                  className={`h-6 rounded-pill px-xs text-2xs font-semibold flex items-center gap-3xs shrink-0 border ${
                    isAudioChannelsOpen
                      ? 'bg-action-primary/15 text-action-primary border-action-primary/40'
                      : 'bg-background text-text-secondary border-border-subtle hover:text-text-primary'
                  }`}
                >
                  <Sliders size={12} weight="bold" />
                  <span className={PANE_DENSITY_CLASS.labelVisible}>Audio Channels</span>
                </Button>
              }
            >
              <div data-testid="media-channel-topology-panel">
                {selectedMediaTopology ? (
                  <MediaTopologyAuditionPanel
                    key={selectedMediaItem.id}
                    mediaId={selectedMediaItem.id}
                    topology={selectedMediaTopology}
                    onClose={() => setAudioChannelsItemId(null)}
                    onRename={(channelId, name) => {
                      void window.api.media
                        .updateAudioChannel(selectedMediaItem.id, channelId, { name })
                        .then((res) => {
                          if (res.success) void fetchCategoryContents()
                        })
                    }}
                    onSetRole={(channelId, role) => {
                      void window.api.media
                        .updateAudioChannel(selectedMediaItem.id, channelId, { role })
                        .then((res) => {
                          if (res.success) void fetchCategoryContents()
                        })
                    }}
                  />
                ) : (
                  <div className="flex flex-col gap-xs">
                    <div className="flex items-center justify-between gap-xs">
                      <span className="text-xs font-semibold text-text-secondary">
                        Audio Channels
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setAudioChannelsItemId(null)}
                        aria-label="Close channel topology"
                        data-testid="channel-topology-close"
                        className="h-5 w-5 p-0 text-text-muted hover:text-text-primary shrink-0"
                      >
                        <X size={12} weight="bold" />
                      </Button>
                    </div>
                    <p className="text-[10px] text-text-muted">
                      {selectedMediaItem.audioProbeError
                        ? selectedMediaItem.audioProbeError
                        : 'No channel topology stored yet. Reprocess metadata to probe audio streams.'}
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        void reprocessMetadata(selectedMediaItem.id)
                      }}
                    >
                      Probe channels
                    </Button>
                  </div>
                )}
              </div>
            </Popover>
          )}
        </div>
      </div>

      {/* Slide Category & Search Filter Toolbar */}
      {activeCategory === 'slides' && (
        <div className="px-sm py-3xs border-b border-border-subtle bg-background-secondary/10 flex flex-wrap items-center justify-between gap-xs shrink-0">
          <div className="relative flex-1 min-w-[140px] max-w-xs">
            <MagnifyingGlass
              size={12}
              className="absolute left-xs top-1/2 -translate-y-1/2 text-text-muted z-10"
            />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search slide decks..."
              className="h-auto min-h-0 w-full pl-[24px] pr-xs py-[2px] bg-background border border-border rounded text-[11px] text-text-primary focus:outline-none focus:border-action-primary"
            />
          </div>
          <div className="flex items-center gap-[4px] overflow-x-auto scrollbar-none">
            {['All', 'Sermon', 'Announcement', 'Notice', 'Timer', 'General'].map((cat) => (
              <Button
                key={cat}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCategoryFilter(cat)}
                className={`h-auto min-h-0 [&_svg]:size-[unset] px-2xs py-[2px] rounded text-[10px] font-semibold cursor-pointer border transition-colors ${
                  categoryFilter === cat
                    ? 'bg-action-primary text-white border-action-primary'
                    : 'bg-background hover:bg-background-secondary text-text-muted border-border-subtle'
                }`}
              >
                <span className={PANE_DENSITY_CLASS.iconOnly}>{cat.charAt(0)}</span>
                <span className={PANE_DENSITY_CLASS.labelVisible}>{cat}</span>
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* Grid of items */}
      <div className="flex-1 min-h-0 overflow-y-auto p-sm flex flex-col gap-xs min-w-0 scrollbar-thin">
        {activeCategory === 'slides' ? (
          <QuickAccessStrip
            section="slides"
            pinned={favoriteSlides.map((d) => ({ id: d.id, title: d.title }))}
            recent={recentDecks.map((d) => ({ id: d.id, title: d.title }))}
            frequent={mostUsedDecks.map((d) => ({ id: d.id, title: d.title }))}
            onSelect={(id) => {
              const deck =
                slidesList.find((d) => d.id === id) || recentDecks.find((d) => d.id === id)
              if (deck) {
                void logSlideUsage(deck.id)
                onPreviewSlideDeck?.(deck)
              }
            }}
          />
        ) : (
          <QuickAccessStrip
            section="media"
            pinned={favoriteMedia.map((m) => ({ id: m.id, title: m.title }))}
            recent={recentUsed.map((m) => ({ id: m.id, title: m.title }))}
            frequent={mostUsed.map((m) => ({ id: m.id, title: m.title }))}
            onSelect={(id) => {
              const item =
                mediaList.find((m) => m.id === id) ||
                recentUsed.find((m) => m.id === id) ||
                recentUploads.find((m) => m.id === id)
              if (item) {
                void logUsage(item.id)
                const asBackground = activeCategory === 'loops' || item.mediaType === 'background'
                onSelectMedia(item.filePath, {
                  asBackground,
                  mediaType: item.mediaType,
                  title: item.title
                })
              }
            }}
          />
        )}
        <div className="flex flex-wrap gap-md items-start content-start">
          {loading && (
            <div className="text-[10px] text-text-muted font-mono animate-pulse w-full text-center">
              Loading folder contents...
            </div>
          )}

          {!loading && activeCategory === 'slides' && (
            <>
              {/* New Deck Card */}
              <div
                onClick={handleCreateNewDeck}
                className="flex-shrink-0 w-32 h-[100px] bg-background-elevated/40 border border-dashed border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col justify-center items-center gap-xs cursor-pointer transition-all duration-fast hover:shadow-sm"
                title="Create a new slide deck"
              >
                <div className="text-xl flex items-center justify-center h-10 w-10 bg-action-primary/10 text-action-primary rounded-full">
                  <Plus size={16} weight="bold" />
                </div>
                <div className="text-[10px] font-bold text-action-primary">New Deck</div>
              </div>

              {/* Import PowerPoint Card */}
              <div
                onClick={handleImportPowerPoint}
                className="flex-shrink-0 w-32 h-[100px] bg-background-elevated/40 border border-dashed border-[#d24726]/60 hover:border-[#d24726] rounded-md p-xs flex flex-col justify-center items-center gap-xs cursor-pointer transition-all duration-fast hover:shadow-sm"
                title="Import PowerPoint presentation (.pptx / .ppsx / .ppt)"
              >
                <div className="text-xl flex items-center justify-center h-10 w-10 bg-[#d24726]/10 text-[#d24726] rounded-full">
                  <Presentation size={16} weight="bold" />
                </div>
                <div className="text-[10px] font-bold text-[#d24726]">Import PPTX</div>
              </div>

              {/* Import ODP Card */}
              <div
                onClick={handleImportOdp}
                className="flex-shrink-0 w-32 h-[100px] bg-background-elevated/40 border border-dashed border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col justify-center items-center gap-xs cursor-pointer transition-all duration-fast hover:shadow-sm"
                title="Import an OpenDocument Presentation (.odp)"
              >
                <div className="text-xl flex items-center justify-center h-10 w-10 bg-action-primary/10 text-action-primary rounded-full">
                  <BookOpen size={16} weight="bold" />
                </div>
                <div className="text-[10px] font-bold text-action-primary">Import ODP</div>
              </div>

              {/* Import PDF Card */}
              <div
                onClick={handleImportPdf}
                className="flex-shrink-0 w-32 h-[100px] bg-background-elevated/40 border border-dashed border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col justify-center items-center gap-xs cursor-pointer transition-all duration-fast hover:shadow-sm"
                title="Import a PDF document"
              >
                <div className="text-xl flex items-center justify-center h-10 w-10 bg-action-primary/10 text-action-primary rounded-full">
                  <FilePdf size={16} weight="bold" />
                </div>
                <div className="text-[10px] font-bold text-action-primary">Import PDF</div>
              </div>

              {/* List of Decks */}
              {filterSlideDecks(slidesList, categoryFilter, searchQuery).map((deck) => {
                let count = 0
                const isImported = isImportedDeck(deck)
                const importType = getImportType(deck)
                if (deck.content) {
                  try {
                    const data = JSON.parse(deck.content)
                    if (data && typeof data === 'object' && !Array.isArray(data)) {
                      count = (data.slides || []).length
                    } else if (Array.isArray(data)) {
                      count = data.length
                    }
                  } catch {
                    // ignore JSON parse error
                  }
                }
                return (
                  <div
                    key={deck.id}
                    onClick={() => onPreviewSlideDeck?.(deck)}
                    onDoubleClick={() => onAddSlideDeckToFlow?.(deck)}
                    onContextMenu={(e) => handleContextMenu(e, 'deck', { deck })}
                    className="flex-shrink-0 w-32 h-[100px] bg-background border border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col justify-between cursor-pointer transition-all duration-fast hover:shadow-sm group relative"
                    title="Right-click for options. Double-click to add to agenda."
                  >
                    <div className="text-lg flex items-center justify-center h-12 bg-background-secondary rounded-sm">
                      {isImported
                        ? importType === 'pdf'
                          ? '📄'
                          : importType === 'odp'
                            ? '📊'
                            : '📈'
                        : '🔲'}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="text-[10px] font-semibold text-text-secondary truncate text-center">
                        {deck.title}
                      </div>
                      <div className="text-[8px] text-text-muted text-center font-mono flex items-center justify-center gap-1">
                        <span>
                          {count} {count === 1 ? 'Slide' : 'Slides'}
                        </span>
                        {deck.category && deck.category !== 'General' && (
                          <span className="text-[7px] bg-action-primary/20 text-action-primary px-[3px] py-[0.5px] rounded-sm font-sans font-bold leading-none">
                            {deck.category}
                          </span>
                        )}
                        {isImported && (
                          <span
                            className={`text-[7px] text-white px-[3px] py-[0.5px] rounded-sm font-sans font-bold leading-none uppercase ${
                              importType === 'pdf'
                                ? 'bg-status-danger'
                                : importType === 'odp'
                                  ? 'bg-action-primary'
                                  : 'bg-[#d24726]'
                            }`}
                          >
                            {importType || 'PPTX'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </>
          )}

          {!loading && isMediaCategory && (
            <>
              {/* System/Mock Loops shown at the Root of loops category */}
              {activeCategory === 'loops' && currentFolderId === null && (
                <>
                  {systemLoops.map((item) => {
                    const isSelected = isBuiltInSelected(item)
                    return (
                      <div
                        key={item.id}
                        onClick={() => selectBuiltInBackground(item)}
                        onDoubleClick={() => {
                          if (item.kind === 'black') {
                            onDoubleClickMedia?.(SOLID_BLACK_BACKGROUND)
                          } else if (item.kind === 'color') {
                            onDoubleClickMedia?.(makeSolidColorBackground(customSolidColor))
                          } else {
                            onDoubleClickMedia?.(item.name)
                          }
                        }}
                        className={`flex-shrink-0 w-[168px] h-[130px] bg-background border rounded-md p-xs flex flex-col gap-[5px] cursor-pointer transition-all duration-fast hover:shadow-sm relative ${
                          isSelected
                            ? 'border-action-primary ring-2 ring-action-primary/50 bg-action-primary/5'
                            : 'border-border-subtle hover:border-action-primary'
                        }`}
                        title={
                          item.kind === 'color'
                            ? 'Click to pick a solid color background. Double click to go live.'
                            : 'Click to preview background. Double click to go live.'
                        }
                      >
                        <div className="text-2xl flex items-center justify-center flex-1 bg-background-secondary rounded-sm overflow-hidden relative">
                          {item.kind === 'black' ? (
                            <div className="absolute inset-0 bg-black rounded-sm" />
                          ) : item.kind === 'color' ? (
                            <>
                              <div
                                className="absolute inset-0 rounded-sm"
                                style={{ backgroundColor: customSolidColor }}
                              />
                              {/* eslint-disable-next-line no-restricted-syntax -- vrs-103: native color input */}
                              <input
                                type="color"
                                value={customSolidColor}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  selectBuiltInBackground(item)
                                }}
                                onChange={(e) => {
                                  const hex = e.target.value
                                  setCustomSolidColor(hex)
                                  selectBuiltInBackground(item, hex)
                                }}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                                aria-label="Pick custom background color"
                              />
                            </>
                          ) : (
                            item.thumbnail
                          )}
                          {isSelected && (
                            <div className="absolute top-[4px] left-[4px] bg-action-primary text-white p-[2px] rounded-full z-10 shadow-sm">
                              <Check size={10} weight="bold" />
                            </div>
                          )}
                        </div>
                        <div className="text-[10px] font-semibold text-text-secondary truncate text-center leading-tight py-[2px]">
                          {item.name}
                        </div>
                      </div>
                    )
                  })}
                </>
              )}

              {/* List of Logical Folders */}
              {folders.map((folder) => (
                <div
                  key={folder.id}
                  onDoubleClick={() => navigateToFolder(folder.id, folder.name)}
                  onContextMenu={(e) => handleContextMenu(e, 'folder', { folder })}
                  className="flex-shrink-0 w-[168px] h-[130px] bg-background/60 border border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col gap-[5px] cursor-pointer transition-all duration-fast hover:shadow-sm group relative"
                  title="Double click to open. Right click to manage."
                >
                  <div className="flex items-center justify-center flex-1 bg-[#fef08a]/20 border border-[#fde047]/10 rounded-sm">
                    <Folder size={28} weight="fill" className="text-[#facc15]" />
                  </div>
                  <div className="text-[10px] font-semibold text-text-secondary truncate text-center leading-tight py-[2px]">
                    {folder.name}
                  </div>
                </div>
              ))}

              {/* Virtualized media cards */}
              {mediaList.length > 0 && (
                <div
                  ref={mediaGridHostRef}
                  className="w-full basis-full h-[min(60vh,520px)] min-h-[200px]"
                >
                  <MediaItemsVirtualGrid
                    items={mediaList}
                    width={mediaGridWidth}
                    selectedIds={selectedIds}
                    missingIds={[]}
                    getMediaThumbnail={getMediaThumbnail}
                    onItemClick={handleItemClick}
                    onDoubleClickMedia={onDoubleClickMedia}
                    setSelectedIds={setSelectedIds}
                    handleContextMenu={handleContextMenu}
                    setIsRecoveryOpen={setIsRecoveryOpen}
                  />
                </div>
              )}

              {folders.length === 0 &&
                mediaList.length === 0 &&
                (activeCategory !== 'loops' || currentFolderId !== null) && (
                  <div className="text-[10px] text-text-muted font-mono w-full text-center">
                    This folder is empty. Click Import to add files.
                  </div>
                )}
            </>
          )}

          {!loading && activeCategory === 'recent' && (
            <>
              {recentUploads.length > 0 ? (
                <div
                  ref={mediaGridHostRef}
                  className="w-full basis-full h-[min(60vh,520px)] min-h-[200px]"
                >
                  <MediaItemsVirtualGrid
                    items={recentUploads}
                    width={mediaGridWidth}
                    selectedIds={selectedIds}
                    missingIds={missingIds}
                    getMediaThumbnail={getMediaThumbnail}
                    onItemClick={handleItemClick}
                    onDoubleClickMedia={onDoubleClickMedia}
                    setSelectedIds={setSelectedIds}
                    handleContextMenu={handleContextMenu}
                    setIsRecoveryOpen={setIsRecoveryOpen}
                  />
                </div>
              ) : (
                <div className="text-[10px] text-text-muted font-mono w-full text-center">
                  No recent uploads found.
                </div>
              )}
            </>
          )}

          {!loading &&
            activeCategory === 'themes' &&
            mediaItems.themes.map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectMedia(item.name)}
                className="flex-shrink-0 w-32 h-[100px] bg-background border border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col justify-between cursor-pointer transition-all duration-fast hover:shadow-sm"
              >
                <div className="text-xl flex items-center justify-center h-12 bg-background-secondary rounded-sm">
                  {item.thumbnail}
                </div>
                <div className="text-[10px] font-semibold text-text-secondary truncate text-center">
                  {item.name}
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* Inline Overlay Modal for Creating/Renaming Folders and Items */}
      <Modal
        isOpen={!!modalState.type}
        onClose={() => setModalState({ type: null, value: '' })}
        title={
          modalState.type === 'createFolder'
            ? 'Create New Folder'
            : modalState.type === 'createDeck'
              ? 'Create Slide Deck'
              : modalState.type === 'renameFolder'
                ? 'Rename Folder'
                : 'Rename File'
        }
        size="sm"
        bodyClassName="p-lg flex flex-col gap-md bg-background-elevated"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setModalState({ type: null, value: '' })}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="media-browser-modal-form"
              variant="primary"
              size="sm"
              disabled={!modalState.value.trim()}
            >
              {modalState.type === 'createDeck' || modalState.type === 'createFolder'
                ? 'Create'
                : 'Save'}
            </Button>
          </>
        }
      >
        <form id="media-browser-modal-form" onSubmit={handleModalSubmit}>
          <Input
            autoFocus
            type="text"
            value={modalState.value}
            onChange={(e) => setModalState({ ...modalState, value: e.target.value })}
            placeholder={
              modalState.type === 'createFolder'
                ? 'Folder Name'
                : modalState.type === 'createDeck'
                  ? 'Deck title'
                  : 'New name'
            }
            className="text-xs"
          />
        </form>
      </Modal>

      {/* Context Menu for Slides/Folders/Media */}
      {contextMenu?.visible && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed w-44 rounded-md bg-background-elevated border border-border-subtle shadow-lg z-50 overflow-hidden py-2xs"
        >
          {contextMenu.type === 'deck' && contextMenu.deck && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('preview', { deck: contextMenu.deck })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
              >
                <BookOpen size={11} weight="bold" />
                Preview Deck
              </Button>
              {!isImportedDeck(contextMenu.deck) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleContextAction('edit', { deck: contextMenu.deck })}
                  className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
                >
                  <Pencil size={11} weight="bold" />
                  Edit Slide Deck
                </Button>
              )}
              {isImportedDeck(contextMenu.deck) && !isPdfDeck(contextMenu.deck) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleContextAction('convertToNative', { deck: contextMenu.deck })}
                  className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-action-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
                >
                  <ArrowsClockwise size={11} weight="bold" />
                  Convert to Native Deck
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  void toggleSlideFavorite(contextMenu.deck!.id)
                  setContextMenu(null)
                }}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
              >
                <Star size={11} weight={contextMenu.deck?.isFavorite ? 'fill' : 'bold'} />
                {contextMenu.deck?.isFavorite ? 'Unpin' : 'Pin'} Slide Deck
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('clone', { deck: contextMenu.deck })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
              >
                <Copy size={11} weight="bold" />
                Clone Slide Deck
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('add', { deck: contextMenu.deck })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Plus size={11} weight="bold" />
                Add to Agenda
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('present', { deck: contextMenu.deck })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-action-primary hover:bg-action-primary/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Play size={11} weight="fill" />
                Present Live
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('delete', { deck: contextMenu.deck })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-status-danger hover:bg-status-danger/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Trash size={11} weight="bold" />
                Delete Slide Deck
              </Button>
            </>
          )}

          {contextMenu.type === 'folder' && contextMenu.folder && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('rename', { folder: contextMenu.folder })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
              >
                <Pencil size={11} weight="bold" />
                Rename Folder
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('delete', { folder: contextMenu.folder })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-status-danger hover:bg-status-danger/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Trash size={11} weight="bold" />
                Delete Folder
              </Button>
            </>
          )}

          {contextMenu.type === 'media' && contextMenu.media && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  void toggleFavorite(contextMenu.media!.id)
                  setContextMenu(null)
                }}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
              >
                <Star size={11} weight={contextMenu.media.isFavorite ? 'fill' : 'bold'} />
                {contextMenu.media.isFavorite ? 'Unpin' : 'Pin'} Media
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('present', { media: contextMenu.media })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-action-primary hover:bg-action-primary/10 cursor-pointer border-0 bg-transparent"
              >
                <Play size={11} weight="fill" />
                Present Live
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('add', { media: contextMenu.media })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Plus size={11} weight="bold" />
                Add to Agenda
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('rename', { media: contextMenu.media })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Pencil size={11} weight="bold" />
                Rename File
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('reprocess', { media: contextMenu.media })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <ArrowLeft size={11} weight="bold" />
                Reprocess Metadata
              </Button>
              {(contextMenu.media.mediaType === 'video' ||
                contextMenu.media.mediaType === 'background' ||
                contextMenu.media.mediaType === 'audio') && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleContextAction('toggle-loop', { media: contextMenu.media })}
                    className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none flex items-center justify-between w-full px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
                  >
                    <div className="flex items-center gap-xs">
                      <Repeat size={11} weight="bold" />
                      <span>Loop Playback</span>
                    </div>
                    {(contextMenu.media.loop !== null ? !!contextMenu.media.loop : true) && (
                      <Check size={11} weight="bold" className="text-action-primary" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      handleContextAction('toggle-preload', { media: contextMenu.media })
                    }
                    className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none flex items-center justify-between w-full px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
                  >
                    <div className="flex items-center gap-xs">
                      <ClockCounterClockwise size={11} weight="bold" />
                      <span>Preload File</span>
                    </div>
                    {contextMenu.media.preload !== 'none' && (
                      <Check size={11} weight="bold" className="text-action-primary" />
                    )}
                  </Button>
                </>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('relink', { media: contextMenu.media })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-status-warning hover:bg-status-warning/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Link size={11} weight="bold" />
                Relink File...
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleContextAction('delete', { media: contextMenu.media })}
                className="h-auto min-h-0 [&_svg]:size-[unset] rounded-none justify-start flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-status-danger hover:bg-status-danger/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Trash size={11} weight="bold" />
                Delete File
              </Button>
            </>
          )}
        </div>
      )}

      {/* Missing Media File Recovery Modal */}
      <MediaRecoveryModal
        isOpen={isRecoveryOpen}
        onClose={() => setIsRecoveryOpen(false)}
        missingItems={mediaList
          .concat(recentUploads)
          .filter(
            (item, idx, arr) =>
              arr.findIndex((t) => t.id === item.id) === idx && missingIds.includes(item.id)
          )}
        onRelinkItem={handleRelinkItem}
        onDeleteItem={async (id) => {
          await deleteMediaAndClearQueue(id)
          await checkMissingFiles()
          toast('Removed media item reference', 'success')
        }}
        onAutoRelinkFolder={handleAutoRelinkFolder}
        onRefreshMissing={checkMissingFiles}
      />
    </div>
  )
}
