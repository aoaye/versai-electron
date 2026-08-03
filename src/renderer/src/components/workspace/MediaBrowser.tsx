import React, { useEffect, useState } from 'react'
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
  Check
} from '@phosphor-icons/react'
import {
  useMediaStore,
  useSlideStore,
  usePresentationStore,
  useOutputStore,
  useServiceFlowStore
} from '../../stores'
import { SlideInfo, MediaFolder, MediaInfo } from '../../../../shared/types'
import { useToast } from '../ui/Toast'

export interface MediaBrowserProps {
  onSelectMedia: (name: string) => void
  onDoubleClickMedia?: (name: string) => void
  onAddMediaToFlow?: (media: MediaInfo) => void
  onPreviewSlideDeck?: (deck: SlideInfo) => void
  onAddSlideDeckToFlow?: (deck: SlideInfo) => void
  onEditSlideDeck?: (deck: SlideInfo) => void
}

export const MediaBrowser: React.FC<MediaBrowserProps> = ({
  onSelectMedia,
  onDoubleClickMedia,
  onAddMediaToFlow,
  onPreviewSlideDeck,
  onAddSlideDeckToFlow,
  onEditSlideDeck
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
    navigateToFolder,
    navigateUp,
    createFolder,
    deleteFolder,
    renameFolder,
    importFiles,
    deleteItem,
    renameItem,
    setLiveBackgroundMedia,
    goLiveBackgroundMedia,
    reprocessMetadata
  } = useMediaStore()

  const { slidesList, fetchSlides, createSlideDeck, deleteSlideDeck } = useSlideStore()
  const { setSlides, setActiveSlideId, setLiveSlides, setLiveSlideId } = usePresentationStore()
  const { toast, updateToast } = useToast()

  // Modals / Dialogs overlay state
  const [modalState, setModalState] = useState<{
    type: 'createFolder' | 'renameFolder' | 'renameItem' | null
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

  const handleCreateNewDeck = async (): Promise<void> => {
    const title = window.prompt('Enter slide deck title:')
    if (!title || !title.trim()) return

    const placeholderSlides = [
      { id: `slide-1`, text: `${title.trim()}\n\nSlide 1 text content` },
      { id: `slide-2`, text: `Key teachings and details` },
      { id: `slide-3`, text: `Benediction & Closing notes` }
    ]

    await createSlideDeck(title.trim(), JSON.stringify(placeholderSlides))
    toast(`Created slide deck "${title.trim()}"`, 'success')
  }

  const isImportedDeck = (deck: SlideInfo): boolean => {
    if (!deck.content) return false
    try {
      const data = JSON.parse(deck.content)
      return data && typeof data === 'object' && !Array.isArray(data) && data.type === 'powerpoint'
    } catch {
      return false
    }
  }

  const handleContextAction = async (
    action:
      | 'add'
      | 'present'
      | 'preview'
      | 'delete'
      | 'edit'
      | 'rename'
      | 'reprocess'
      | 'toggle-loop'
      | 'toggle-preload',
    target: { deck?: SlideInfo; folder?: MediaFolder; media?: MediaInfo }
  ): Promise<void> => {
    if (contextMenu?.type === 'deck' && target.deck) {
      const deck = target.deck
      if (action === 'delete') {
        if (window.confirm(`Are you sure you want to delete "${deck.title}"?`)) {
          await deleteSlideDeck(deck.id)
          toast(`Deleted slide deck "${deck.title}"`, 'success')
        }
        return
      }

      let parsedSlides: { id: string; text: string }[] = []
      if (deck.content) {
        try {
          const data = JSON.parse(deck.content)
          if (data && typeof data === 'object' && !Array.isArray(data)) {
            parsedSlides = data.slides || []
          } else if (Array.isArray(data)) {
            parsedSlides = data
          }
        } catch (e) {
          console.error('Failed to parse deck content:', e)
        }
      }

      if (parsedSlides.length === 0) {
        parsedSlides = [{ id: `${deck.id}-1`, text: deck.title }]
      }

      if (action === 'preview') {
        onPreviewSlideDeck?.(deck)
      } else if (action === 'edit') {
        onEditSlideDeck?.(deck)
      } else if (action === 'add') {
        onAddSlideDeckToFlow?.(deck)
      } else if (action === 'present') {
        if (onPreviewSlideDeck) {
          onPreviewSlideDeck(deck)
        } else {
          setSlides(parsedSlides)
          setActiveSlideId(parsedSlides[0].id)
        }
        setLiveSlides(parsedSlides)
        setLiveSlideId(parsedSlides[0].id)
        useOutputStore.getState().setLiveOutputText(parsedSlides[0].text)

        const activeServiceId = useServiceFlowStore.getState().activeId
        if (activeServiceId) {
          useServiceFlowStore.getState().setLiveId(activeServiceId)
        }
        goLiveBackgroundMedia()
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
          await deleteItem(media.id)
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
        setLiveBackgroundMedia(media.filePath)
        toast(`Presenting ${media.title} live`, 'success')
      } else if (action === 'add') {
        onAddMediaToFlow?.(media)
        toast(`Added "${media.title}" to Agenda`, 'success')
      } else if (action === 'reprocess') {
        toast(`Reprocessing metadata for "${media.title}"…`, 'info')
        await reprocessMetadata(media.id)
        toast(`Metadata updated for "${media.title}"`, 'success')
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

  // System background loops
  const systemLoops = [
    { id: 'loop1', name: 'Ambient Purple Motion', thumbnail: '🟣' },
    { id: 'loop2', name: 'Ethereal Cloud Slow', thumbnail: '☁️' },
    { id: 'loop3', name: 'Golden Particle Spark', thumbnail: '✨' },
    { id: 'loop4', name: 'Midnight Deep Blue Wave', thumbnail: '🌊' }
  ]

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
          src={`local-file:///${item.filePath.replace(/\\/g, '/')}`}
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
            src={`local-file:///${item.thumbnailPath.replace(/\\/g, '/')}`}
            alt={item.title}
            className="h-full w-full object-cover rounded-sm pointer-events-none"
          />
        )
      }
      return <Video size={20} className="text-action-primary" />
    }
    if (item.mediaType === 'image') {
      return (
        <img
          src={`local-file:///${item.filePath.replace(/\\/g, '/')}`}
          alt={item.title}
          className="h-full w-full object-cover rounded-sm pointer-events-none"
        />
      )
    }
    if (item.mediaType === 'audio') return <MusicNotes size={20} className="text-[#3b82f6]" />
    return <span>🎥</span>
  }

  /** Format seconds into m:ss */
  const formatDuration = (seconds: number): string => {
    const m = Math.floor(seconds / 60)
    const s = Math.floor(seconds % 60)
    return `${m}:${String(s).padStart(2, '0')}`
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
    <div className="flex flex-col h-full bg-background-elevated select-none">
      {/* Categories tab bar */}
      <div className="px-sm border-b border-border-subtle bg-background-secondary/20 flex items-center gap-1 overflow-x-auto scrollbar-none">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setActiveCategory(id)}
            className={`flex items-center gap-[5px] px-[10px] py-[7px] text-[11px] font-semibold whitespace-nowrap cursor-pointer border-0 bg-transparent transition-colors duration-fast relative shrink-0 ${
              activeCategory === id
                ? 'text-action-primary'
                : 'text-text-muted hover:text-text-secondary'
            }`}
          >
            <Icon size={13} weight={activeCategory === id ? 'fill' : 'regular'} />
            {label}
            {activeCategory === id && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-action-primary rounded-t-full" />
            )}
          </button>
        ))}
      </div>

      {/* Directory Folder Navigation Header (for media types) */}
      {isMediaCategory && (
        <div className="px-md py-2xs border-b border-border-subtle bg-background-secondary/10 flex items-center justify-between text-xs">
          <div className="flex items-center gap-xs">
            {breadcrumbs.length > 1 && (
              <button
                onClick={navigateUp}
                className="p-1 rounded bg-background hover:bg-background-secondary text-text-secondary border border-border-subtle cursor-pointer flex items-center justify-center"
                title="Go up one folder"
              >
                <ArrowLeft size={10} weight="bold" />
              </button>
            )}
            <div className="flex items-center gap-1 font-mono text-[10px] text-text-secondary">
              {breadcrumbs.map((b, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && <span className="text-text-muted">/</span>}
                  <span
                    onClick={() => navigateToFolder(b.id, b.name)}
                    className="hover:underline hover:text-text-primary cursor-pointer font-bold"
                  >
                    {b.name}
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="flex gap-xs">
            <button
              onClick={() => setModalState({ type: 'createFolder', value: '' })}
              className="px-sm py-[2px] rounded bg-background hover:bg-background-secondary text-text-secondary border border-border-subtle cursor-pointer flex items-center gap-1 text-[10px] font-bold"
            >
              <FolderPlus size={12} />
              New Folder
            </button>
            <button
              onClick={handleImportTrigger}
              className="px-sm py-[2px] rounded bg-action-primary hover:bg-action-primary-hover text-white border-0 cursor-pointer flex items-center gap-1 text-[10px] font-bold shadow-sm"
            >
              <UploadSimple size={12} weight="bold" />
              Import File
            </button>
          </div>
        </div>
      )}

      {/* Grid of items */}
      <div className="flex-1 overflow-y-auto p-md flex flex-wrap gap-md items-start content-start min-w-0 scrollbar-thin">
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

            {/* List of Decks */}
            {slidesList.map((deck) => {
              let count = 0
              const isImported = isImportedDeck(deck)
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
                    🔲
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="text-[10px] font-semibold text-text-secondary truncate text-center">
                      {deck.title}
                    </div>
                    <div className="text-[8px] text-text-muted text-center font-mono flex items-center justify-center gap-1">
                      <span>
                        {count} {count === 1 ? 'Slide' : 'Slides'}
                      </span>
                      {isImported && (
                        <span className="text-[7px] bg-[#d24726] text-white px-[3px] py-[0.5px] rounded-sm font-sans font-bold leading-none">
                          PPTX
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
                {systemLoops.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => onSelectMedia(item.name)}
                    className="flex-shrink-0 w-[168px] h-[130px] bg-background border border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col gap-[5px] cursor-pointer transition-all duration-fast hover:shadow-sm"
                  >
                    <div className="text-2xl flex items-center justify-center flex-1 bg-background-secondary rounded-sm">
                      {item.thumbnail}
                    </div>
                    <div className="text-[10px] font-semibold text-text-secondary truncate text-center leading-tight py-[2px]">
                      {item.name}
                    </div>
                  </div>
                ))}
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

            {/* List of Media Items */}
            {mediaList.map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectMedia(item.filePath)}
                onDoubleClick={() => onDoubleClickMedia?.(item.filePath)}
                onContextMenu={(e) => handleContextMenu(e, 'media', { media: item })}
                className="flex-shrink-0 w-[168px] h-[130px] bg-background border border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col gap-[5px] cursor-pointer transition-all duration-fast hover:shadow-sm group relative"
                title="Click to preview background. Double click to go live. Right click for options."
              >
                <div className="flex items-center justify-center flex-1 bg-background-secondary rounded-sm overflow-hidden relative">
                  {getMediaThumbnail(item)}
                  {/* Duration badge for video/audio */}
                  {item.duration != null && (
                    <span className="absolute bottom-[3px] right-[4px] bg-black/75 text-white text-[9px] font-mono px-[4px] py-[1px] rounded-sm leading-none">
                      {formatDuration(item.duration)}
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-semibold text-text-secondary truncate text-center leading-tight py-[2px]">
                  {item.title}
                </div>
              </div>
            ))}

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
            {recentUploads.map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectMedia(item.filePath)}
                onDoubleClick={() => onDoubleClickMedia?.(item.filePath)}
                onContextMenu={(e) => handleContextMenu(e, 'media', { media: item })}
                className="flex-shrink-0 w-[168px] h-[130px] bg-background border border-border-subtle hover:border-action-primary rounded-md p-xs flex flex-col gap-[5px] cursor-pointer transition-all duration-fast hover:shadow-sm group relative"
                title="Click to preview background. Double click to go live. Right click for options."
              >
                <div className="flex items-center justify-center flex-1 bg-background-secondary rounded-sm overflow-hidden relative">
                  {getMediaThumbnail(item)}
                  {item.duration != null && (
                    <span className="absolute bottom-[3px] right-[4px] bg-black/75 text-white text-[9px] font-mono px-[4px] py-[1px] rounded-sm leading-none">
                      {formatDuration(item.duration)}
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-semibold text-text-secondary truncate text-center leading-tight py-[2px]">
                  {item.title}
                </div>
              </div>
            ))}

            {recentUploads.length === 0 && (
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

      {/* Inline Overlay Modal for Creating/Renaming Folders and Items */}
      {modalState.type && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 animate-fade-in">
          <form
            onSubmit={handleModalSubmit}
            className="bg-background-elevated border border-border-subtle rounded-lg shadow-xl p-lg w-80 flex flex-col gap-md"
          >
            <div className="text-xs font-bold text-text-primary">
              {modalState.type === 'createFolder' && 'Create New Folder'}
              {modalState.type === 'renameFolder' && 'Rename Folder'}
              {modalState.type === 'renameItem' && 'Rename File'}
            </div>
            <input
              autoFocus
              type="text"
              value={modalState.value}
              onChange={(e) => setModalState({ ...modalState, value: e.target.value })}
              className="px-sm py-xs bg-background border border-border rounded text-xs text-text-primary focus:outline-none focus:border-action-primary w-full"
              placeholder={modalState.type === 'createFolder' ? 'Folder Name' : 'New name'}
            />
            <div className="flex justify-end gap-sm">
              <button
                type="button"
                onClick={() => setModalState({ type: null, value: '' })}
                className="px-md py-xs rounded bg-background hover:bg-background-secondary border border-border-subtle text-xs font-bold text-text-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!modalState.value.trim()}
                className="px-md py-xs rounded bg-action-primary hover:bg-action-primary-hover border-0 text-xs font-bold text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Context Menu for Slides/Folders/Media */}
      {contextMenu?.visible && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed w-44 rounded-md bg-background-elevated border border-border-subtle shadow-lg z-50 overflow-hidden py-2xs"
        >
          {contextMenu.type === 'deck' && contextMenu.deck && (
            <>
              <button
                type="button"
                onClick={() => handleContextAction('preview', { deck: contextMenu.deck })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
              >
                <BookOpen size={11} weight="bold" />
                Preview Deck
              </button>
              {!isImportedDeck(contextMenu.deck) && (
                <button
                  type="button"
                  onClick={() => handleContextAction('edit', { deck: contextMenu.deck })}
                  className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
                >
                  <Pencil size={11} weight="bold" />
                  Edit Slide Deck
                </button>
              )}
              <button
                type="button"
                onClick={() => handleContextAction('add', { deck: contextMenu.deck })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Plus size={11} weight="bold" />
                Add to Service Flow
              </button>
              <button
                type="button"
                onClick={() => handleContextAction('present', { deck: contextMenu.deck })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-action-primary hover:bg-action-primary/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Play size={11} weight="fill" />
                Present Live
              </button>
              <button
                type="button"
                onClick={() => handleContextAction('delete', { deck: contextMenu.deck })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-status-danger hover:bg-status-danger/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Trash size={11} weight="bold" />
                Delete Slide Deck
              </button>
            </>
          )}

          {contextMenu.type === 'folder' && contextMenu.folder && (
            <>
              <button
                type="button"
                onClick={() => handleContextAction('rename', { folder: contextMenu.folder })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
              >
                <Pencil size={11} weight="bold" />
                Rename Folder
              </button>
              <button
                type="button"
                onClick={() => handleContextAction('delete', { folder: contextMenu.folder })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-status-danger hover:bg-status-danger/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Trash size={11} weight="bold" />
                Delete Folder
              </button>
            </>
          )}

          {contextMenu.type === 'media' && contextMenu.media && (
            <>
              <button
                type="button"
                onClick={() => handleContextAction('present', { media: contextMenu.media })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-action-primary hover:bg-action-primary/10 cursor-pointer border-0 bg-transparent"
              >
                <Play size={11} weight="fill" />
                Present Live
              </button>
              <button
                type="button"
                onClick={() => handleContextAction('add', { media: contextMenu.media })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Plus size={11} weight="bold" />
                Add to Agenda
              </button>

              <button
                type="button"
                onClick={() => handleContextAction('rename', { media: contextMenu.media })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Pencil size={11} weight="bold" />
                Rename File
              </button>
              <button
                type="button"
                onClick={() => handleContextAction('reprocess', { media: contextMenu.media })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <ArrowLeft size={11} weight="bold" />
                Reprocess Metadata
              </button>
              {(contextMenu.media.mediaType === 'video' ||
                contextMenu.media.mediaType === 'background' ||
                contextMenu.media.mediaType === 'audio') && (
                <>
                  <button
                    type="button"
                    onClick={() => handleContextAction('toggle-loop', { media: contextMenu.media })}
                    className="flex items-center justify-between w-full px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
                  >
                    <div className="flex items-center gap-xs">
                      <Repeat size={11} weight="bold" />
                      <span>Loop Playback</span>
                    </div>
                    {(contextMenu.media.loop !== null ? !!contextMenu.media.loop : true) && (
                      <Check size={11} weight="bold" className="text-action-primary" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleContextAction('toggle-preload', { media: contextMenu.media })
                    }
                    className="flex items-center justify-between w-full px-lg py-xs text-xs font-semibold text-text-primary hover:bg-background-secondary cursor-pointer border-0 bg-transparent"
                  >
                    <div className="flex items-center gap-xs">
                      <ClockCounterClockwise size={11} weight="bold" />
                      <span>Preload File</span>
                    </div>
                    {contextMenu.media.preload !== 'none' && (
                      <Check size={11} weight="bold" className="text-action-primary" />
                    )}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => handleContextAction('delete', { media: contextMenu.media })}
                className="flex items-center gap-xs w-full text-left px-lg py-xs text-xs font-semibold text-status-danger hover:bg-status-danger/10 cursor-pointer border-0 bg-transparent border-t border-border-subtle/50 mt-[2px] pt-xs"
              >
                <Trash size={11} weight="bold" />
                Delete File
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
