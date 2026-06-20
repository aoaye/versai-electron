import React, { useState } from 'react'
import { SongWithTags } from '../../../../shared/types'
import { Button, Input } from '../ui'
import { FloppyDisk, Trash, X, Info } from '@phosphor-icons/react'

export interface SongEditorProps {
  song: SongWithTags | null // null means creating a new song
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

export const SongEditor: React.FC<SongEditorProps> = ({ song, onSave, onCancel, onDelete }) => {
  const [title, setTitle] = useState(song ? song.title : '')
  const [artist, setArtist] = useState(song ? song.artist || '' : '')
  const [composer, setComposer] = useState(song ? song.composer || '' : '')
  const [tags, setTags] = useState(song ? song.tags.map((t) => t.name).join(', ') : '')
  const [lyrics, setLyrics] = useState(song ? song.lyrics || '' : '')
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

      const songData = {
        title: title.trim(),
        artist: artist.trim() || null,
        composer: composer.trim() || null,
        lyrics: lyrics.trim() || null,
        verseArrangement: song?.verseArrangement || null,
        isFavorite: song ? song.isFavorite : false
      }

      await onSave(songData, parsedTags)
    } catch (err: unknown) {
      console.error(err)
      setError('Failed to save song. Please try again.')
    } finally {
      setIsSaving(false)
    }
  }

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

  return (
    <div className="flex flex-col h-full bg-background overflow-hidden">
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

        {/* 1. Lyrics Editor at the top with a taller footprint */}
        <div className="flex flex-col gap-2xs h-[320px] shrink-0">
          <div className="flex items-center justify-between">
            <label
              htmlFor="song-lyrics-input"
              className="text-xs font-semibold text-text-secondary"
            >
              Lyrics
            </label>
            {/* Collapsible hover slide splitting tip */}
            <div className="group relative">
              <button
                type="button"
                className="text-indigo-500 hover:text-indigo-600 transition-colors p-[2px] rounded-full hover:bg-indigo-500/10 focus:outline-none flex items-center justify-center cursor-help border-0"
              >
                <Info size={15} weight="bold" />
              </button>
              <div className="absolute right-0 top-6 z-50 w-72 p-sm bg-background-elevated border border-border-subtle rounded-lg shadow-xl opacity-0 scale-95 origin-top-right group-hover:opacity-100 group-hover:scale-100 transition-all duration-normal pointer-events-none text-[11px] text-text-secondary leading-relaxed">
                <span className="font-semibold text-text-primary block mb-xs">
                  Slide Splitting Tip
                </span>
                <span>
                  Use a blank line (double Enter) to split the lyrics into multiple slides. For
                  example:
                </span>
                <pre className="mt-2xs font-mono text-[9px] bg-background p-2xs rounded border border-border-subtle text-text-muted select-none">
                  {`Verse 1\nAmazing grace how sweet the sound\nThat saved a wretch like me\n\nChorus\nMy chains are gone I've been set free\nMy Savior Has ransomed me`}
                </pre>
              </div>
            </div>
          </div>
          <textarea
            id="song-lyrics-input"
            value={lyrics}
            onChange={(e) => setLyrics(e.target.value)}
            placeholder="Enter song lyrics here..."
            className="flex-1 w-full bg-background-elevated border border-border-subtle rounded-md px-lg py-xs text-sm text-text-primary placeholder-text-muted focus:outline-none focus:border-action-primary focus:ring-2 focus:ring-action-primary/20 resize-none font-sans"
          />
        </div>

        {/* 2. Song Metadata Fields below the Lyrics Editor */}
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

        {/* Footer Actions */}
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
  )
}
