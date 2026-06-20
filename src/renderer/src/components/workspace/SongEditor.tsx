import React, { useState, useRef, useEffect, useCallback } from 'react'
import { SongWithTags, SongSectionType } from '../../../../shared/types'
import { Button, Input } from '../ui'
import { FloppyDisk, Trash, X, BookOpen } from '@phosphor-icons/react'
import {
  parseLyricsIntoSections,
  deriveArrangementString,
  SECTION_TYPE_LABELS
} from '../../utils/lyricsParser'
import { SongEditorHelpModal } from './SongEditorHelpModal'

// ─── Palette configuration ───────────────────────────────────────────────────

const SECTION_OPTIONS: Array<{
  type: SongSectionType
  tag: string
  color: string
  bg: string
  activeBg: string
}> = [
  {
    type: 'verse',
    tag: '[verse]',
    color: 'text-indigo-400',
    bg: 'hover:bg-indigo-500/10',
    activeBg: 'bg-indigo-500/15'
  },
  {
    type: 'chorus',
    tag: '[chorus]',
    color: 'text-purple-400',
    bg: 'hover:bg-purple-500/10',
    activeBg: 'bg-purple-500/15'
  },
  {
    type: 'bridge',
    tag: '[bridge]',
    color: 'text-amber-400',
    bg: 'hover:bg-amber-500/10',
    activeBg: 'bg-amber-500/15'
  },
  {
    type: 'tag',
    tag: '[tag]',
    color: 'text-emerald-400',
    bg: 'hover:bg-emerald-500/10',
    activeBg: 'bg-emerald-500/15'
  },
  {
    type: 'outro',
    tag: '[outro]',
    color: 'text-slate-400',
    bg: 'hover:bg-slate-500/10',
    activeBg: 'bg-slate-500/15'
  }
]

/** Colour classes for the live arrangement pill tokens */
const PILL_COLORS: Record<SongSectionType, string> = {
  verse: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/25',
  chorus: 'bg-purple-500/15 text-purple-400 border-purple-500/25',
  bridge: 'bg-amber-500/15 text-amber-400 border-amber-500/25',
  tag: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  outro: 'bg-slate-500/15 text-slate-400 border-slate-500/25'
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface SongEditorProps {
  song: SongWithTags | null
  onSave: (
    songData: {
      title: string
      artist: string | null
      composer: string | null
      lyrics: string | null
      verseArrangement: string | null
      isFavorite: boolean
    },
    tags: string[]
  ) => Promise<void>
  onCancel: () => void
  onDelete?: (id: string) => Promise<void>
}

// ─── Component ────────────────────────────────────────────────────────────────

export const SongEditor: React.FC<SongEditorProps> = ({ song, onSave, onCancel, onDelete }) => {
  const [title, setTitle] = useState(song ? song.title : '')
  const [artist, setArtist] = useState(song ? song.artist || '' : '')
  const [composer, setComposer] = useState(song ? song.composer || '' : '')
  const [tags, setTags] = useState(song ? song.tags.map((t) => t.name).join(', ') : '')
  const [lyrics, setLyrics] = useState(song ? song.lyrics || '' : '')
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)

  // ── Bracket command palette state ──────────────────────────────────────────
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteFilter, setPaletteFilter] = useState('')
  const [paletteActiveIndex, setPaletteActiveIndex] = useState(0)
  /** Caret position (selectionStart) when the palette was opened */
  const paletteOpenPos = useRef<number>(0)
  /** Position of the '[' trigger character in the textarea value */
  const bracketPos = useRef<number>(0)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const paletteRef = useRef<HTMLDivElement>(null)

  // ── Derived arrangement from current lyrics ────────────────────────────────
  const parsedSections = parseLyricsIntoSections(lyrics)
  const arrangementString = deriveArrangementString(parsedSections)

  // ── Filtered palette options ───────────────────────────────────────────────
  const filteredOptions = SECTION_OPTIONS.filter((opt) =>
    opt.type.startsWith(paletteFilter.toLowerCase())
  )

  // Clamp active index when filter narrows the list
  const clampedActiveIndex = Math.min(paletteActiveIndex, Math.max(0, filteredOptions.length - 1))

  // ── Insert selected tag ────────────────────────────────────────────────────
  const insertTag = useCallback(
    (tag: string) => {
      const ta = textareaRef.current
      if (!ta) return

      const before = lyrics.slice(0, bracketPos.current)
      const after = lyrics.slice(paletteOpenPos.current)
      const newLyrics = `${before}${tag}\n${after}`

      setLyrics(newLyrics)
      setPaletteOpen(false)
      setPaletteFilter('')
      setPaletteActiveIndex(0)

      // Restore focus and place cursor after the inserted tag + newline
      requestAnimationFrame(() => {
        ta.focus()
        const newCaret = before.length + tag.length + 1
        ta.setSelectionRange(newCaret, newCaret)
      })
    },
    [lyrics]
  )

  // ── Textarea keydown handler ───────────────────────────────────────────────
  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (paletteOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setPaletteActiveIndex((i) => Math.min(i + 1, filteredOptions.length - 1))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setPaletteActiveIndex((i) => Math.max(i - 1, 0))
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        if (filteredOptions[clampedActiveIndex]) {
          insertTag(filteredOptions[clampedActiveIndex].tag)
        }
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setPaletteOpen(false)
        setPaletteFilter('')
        return
      }
    }
  }

  // ── Textarea change handler ────────────────────────────────────────────────
  const handleLyricsChange = (e: React.ChangeEvent<HTMLTextAreaElement>): void => {
    const val = e.target.value
    const pos = e.target.selectionStart ?? 0
    setLyrics(val)

    // Detect '[' trigger: check if char at current pos−1 is '[' and it's at
    // the start of its line (preceded by newline or start of string)
    const charBefore = val[pos - 1]
    if (charBefore === '[') {
      const lineStart = val.lastIndexOf('\n', pos - 2) + 1
      const lineContent = val.slice(lineStart, pos)
      // Only open palette if '[' is the very first char on this line
      if (lineContent === '[') {
        bracketPos.current = pos - 1
        paletteOpenPos.current = pos
        setPaletteFilter('')
        setPaletteActiveIndex(0)
        setPaletteOpen(true)
        return
      }
    }

    // While palette is open, update filter from chars typed after '['
    if (paletteOpen) {
      const typed = val.slice(bracketPos.current + 1, pos)
      // If user deleted back past the '[', close the palette
      if (pos <= bracketPos.current || typed.includes('\n')) {
        setPaletteOpen(false)
        setPaletteFilter('')
      } else {
        setPaletteFilter(typed)
        setPaletteActiveIndex(0)
      }
    }
  }

  // Close palette on outside click
  useEffect(() => {
    if (!paletteOpen) return
    const handler = (e: MouseEvent): void => {
      if (
        paletteRef.current &&
        !paletteRef.current.contains(e.target as Node) &&
        textareaRef.current &&
        !textareaRef.current.contains(e.target as Node)
      ) {
        setPaletteOpen(false)
        setPaletteFilter('')
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [paletteOpen])

  // ── Save handler ───────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!title.trim()) {
      setError('Title is required')
      return
    }

    setIsSaving(true)
    setError(null)

    try {
      const parsedTags = tags
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0)

      // Derive verseArrangement from section markers in the lyrics
      const sections = parseLyricsIntoSections(lyrics.trim())
      const derivedArrangement = deriveArrangementString(sections) || null

      await onSave(
        {
          title: title.trim(),
          artist: artist.trim() || null,
          composer: composer.trim() || null,
          lyrics: lyrics.trim() || null,
          verseArrangement: derivedArrangement,
          isFavorite: song ? song.isFavorite : false
        },
        parsedTags
      )
    } catch (err: unknown) {
      console.error(err)
      setError('Failed to save song. Please try again.')
    } finally {
      setIsSaving(false)
    }
  }

  // ── Delete handler ─────────────────────────────────────────────────────────
  const handleDeleteClick = async (): Promise<void> => {
    if (!song || !onDelete) return
    if (!window.confirm(`Are you sure you want to delete "${song.title}"?`)) return

    setIsDeleting(true)
    setError(null)

    try {
      await onDelete(song.id)
    } catch (err: unknown) {
      console.error(err)
      setError('Failed to delete song.')
      setIsDeleting(false)
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <>
      <SongEditorHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      <div className="flex flex-col h-full bg-background overflow-hidden">
        {/* Header */}
        <div className="px-md py-xs border-b border-border-subtle bg-background-secondary/30 flex items-center justify-between shrink-0">
          <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            {song ? 'Edit Song' : 'Create New Song'}
          </span>
          <Button variant="ghost" size="sm" onClick={onCancel} className="p-1 rounded-full">
            <X size={14} weight="bold" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-lg flex flex-col gap-md">
          {error && (
            <div className="p-sm bg-red-500/10 border border-red-500/30 text-red-500 text-xs rounded-md">
              {error}
            </div>
          )}

          {/* ── Lyrics editor ─────────────────────────────────────────────── */}
          <div className="flex flex-col gap-2xs h-[320px] shrink-0 relative">
            <div className="flex items-center justify-between">
              <label
                htmlFor="song-lyrics-input"
                className="text-xs font-semibold text-text-secondary"
              >
                Lyrics
              </label>
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="flex items-center gap-xs text-[10px] text-text-muted hover:text-action-primary transition-colors border-0 cursor-pointer bg-transparent px-xs py-[2px] rounded hover:bg-action-primary/5"
                title="Open lyrics editor guide"
              >
                <BookOpen size={13} weight="bold" />
                <span>How to use</span>
              </button>
            </div>

            {/* Textarea + floating palette wrapper */}
            <div className="relative flex-1 flex flex-col min-h-0">
              <textarea
                ref={textareaRef}
                id="song-lyrics-input"
                value={lyrics}
                onChange={handleLyricsChange}
                onKeyDown={handleTextareaKeyDown}
                placeholder={
                  'Enter song lyrics here...\n\nTip: Type [ at the start of a line to tag a section (verse, chorus, bridge...)'
                }
                className="flex-1 w-full h-full bg-background-elevated border border-border-subtle rounded-md px-lg py-sm text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-action-primary focus:ring-2 focus:ring-action-primary/20 resize-none font-sans leading-relaxed"
              />

              {/* ── Bracket command palette ─────────────────────────────── */}
              {paletteOpen && filteredOptions.length > 0 && (
                <div
                  ref={paletteRef}
                  className="absolute left-0 bottom-full mb-1 z-50 w-52 bg-background-elevated border border-border-subtle rounded-lg shadow-xl overflow-hidden animate-fade-in"
                  role="listbox"
                  aria-label="Section type picker"
                >
                  <div className="px-sm pt-sm pb-xs">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-text-muted">
                      Insert section tag
                    </span>
                  </div>
                  {filteredOptions.map((opt, i) => (
                    <button
                      key={opt.type}
                      type="button"
                      role="option"
                      aria-selected={i === clampedActiveIndex}
                      onMouseDown={(e) => {
                        e.preventDefault() // prevent textarea blur
                        insertTag(opt.tag)
                      }}
                      className={`w-full flex items-center justify-between px-sm py-xs text-left transition-colors border-0 cursor-pointer ${
                        i === clampedActiveIndex ? opt.activeBg : 'bg-transparent'
                      } ${opt.bg}`}
                    >
                      <div className="flex items-center gap-sm">
                        <span
                          className={`text-[10px] font-mono font-bold px-xs py-[1px] rounded border ${
                            PILL_COLORS[opt.type]
                          }`}
                        >
                          {opt.tag}
                        </span>
                        <span className={`text-xs font-semibold ${opt.color}`}>
                          {SECTION_TYPE_LABELS[opt.type]}
                        </span>
                      </div>
                      {i === clampedActiveIndex && (
                        <span className="text-[9px] text-text-muted">↵</span>
                      )}
                    </button>
                  ))}
                  <div className="px-sm py-xs border-t border-border-subtle/50">
                    <span className="text-[9px] text-text-muted">
                      ↑↓ navigate · ↵ insert · Esc dismiss
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* ── Live arrangement pill row ───────────────────────────────── */}
            <div className="flex items-center gap-xs flex-wrap min-h-[22px]">
              {parsedSections.length > 0 ? (
                <>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-text-muted shrink-0">
                    Structure
                  </span>
                  {parsedSections.map((section, i) => (
                    <React.Fragment key={i}>
                      {i > 0 && <span className="text-text-muted/40 text-[10px]">·</span>}
                      <span
                        className={`text-[10px] font-mono font-bold px-xs py-[1px] rounded border ${PILL_COLORS[section.type]}`}
                        title={section.label}
                      >
                        {arrangementString.split(' ')[i]}
                      </span>
                    </React.Fragment>
                  ))}
                </>
              ) : (
                <span className="text-[9px] text-text-muted/50 italic">
                  No sections tagged · type [ to add one
                </span>
              )}
            </div>
          </div>

          {/* ── Metadata fields ────────────────────────────────────────────── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-md shrink-0">
            <Input
              label="Title *"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Amazing Grace"
              required
              id="song-title-input"
            />
            <Input
              label="Artist"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              placeholder="e.g. John Newton"
              id="song-artist-input"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-md shrink-0">
            <Input
              label="Composer"
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              placeholder="e.g. Traditional"
              id="song-composer-input"
            />
            <Input
              label="Tags (comma-separated)"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="e.g. Hymn, Worship, Grace"
              id="song-tags-input"
            />
          </div>

          {/* ── Footer actions ─────────────────────────────────────────────── */}
          <div className="border-t border-border-subtle pt-md flex items-center justify-between shrink-0">
            <div>
              {song && onDelete && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  isLoading={isDeleting}
                  disabled={isSaving}
                  onClick={handleDeleteClick}
                  leftIcon={<Trash size={12} weight="bold" />}
                >
                  Delete Song
                </Button>
              )}
            </div>
            <div className="flex gap-sm">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onCancel}
                disabled={isSaving || isDeleting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isSaving}
                disabled={isDeleting}
                leftIcon={<FloppyDisk size={12} weight="bold" />}
              >
                Save Song
              </Button>
            </div>
          </div>
        </form>
      </div>
    </>
  )
}
