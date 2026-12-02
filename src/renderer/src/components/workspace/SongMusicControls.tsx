import React, { useId, useState } from 'react'
import { CaretDown, CaretRight } from '@phosphor-icons/react'
import {
  Badge,
  Button,
  InfoTooltip,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../ui'
import type {
  SongEditorCommand,
  SongEditorDocument,
  SongEditorProjectionState
} from '../../../../shared/songModel'

const KEY_OPTIONS = [
  '',
  'C',
  'C#',
  'Db',
  'D',
  'D#',
  'Eb',
  'E',
  'F',
  'F#',
  'Gb',
  'G',
  'G#',
  'Ab',
  'A',
  'A#',
  'Bb',
  'B'
]

export interface SongMusicControlsProps {
  document: SongEditorDocument
  projection: SongEditorProjectionState
  onDispatch: (command: SongEditorCommand) => void
  onProjectionChange: (next: SongEditorProjectionState) => void
  defaultOpen?: boolean
}

export const SongMusicControls: React.FC<SongMusicControlsProps> = ({
  document,
  projection,
  onDispatch,
  onProjectionChange,
  defaultOpen = false
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const contentId = useId()
  const meta = document.structure.version.meta

  const concertKey = meta.defaultKey ?? meta.originalKey
  const summaryItems: string[] = []
  if (concertKey) summaryItems.push(`Key: ${concertKey}`)
  if (projection.displayKey && projection.displayKey !== concertKey) {
    summaryItems.push(`Display: ${projection.displayKey}`)
  }
  if (projection.capo > 0) summaryItems.push(`Capo ${projection.capo}`)
  if (meta.tempoBpm != null && meta.tempoBpm > 0) summaryItems.push(`${meta.tempoBpm} BPM`)
  if (meta.timeSignature) summaryItems.push(meta.timeSignature)

  return (
    <div
      className="rounded-md border border-border-subtle bg-background-elevated"
      data-testid="song-music-controls"
    >
      <div className="flex flex-wrap items-center justify-between gap-xs px-sm py-xs">
        <div className="flex flex-wrap items-center gap-xs min-w-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={isOpen}
            aria-controls={contentId}
            onClick={() => setIsOpen((v) => !v)}
            className="h-auto min-h-0 px-0 py-0 [&_svg]:size-[unset] inline-flex items-center justify-start gap-xs text-left text-xs font-semibold text-text-secondary hover:bg-transparent hover:text-text-primary transition-colors"
          >
            {isOpen ? (
              <CaretDown size={13} weight="bold" aria-hidden="true" className="shrink-0" />
            ) : (
              <CaretRight size={13} weight="bold" aria-hidden="true" className="shrink-0" />
            )}
            <span>Music &amp; Chords (Stage)</span>
          </Button>
          {!isOpen && summaryItems.length > 0 ? (
            <div
              className="flex flex-wrap items-center gap-2xs"
              data-testid="song-music-controls-summary"
            >
              {summaryItems.map((item) => (
                <Badge key={item} variant="neutral" size="xs">
                  {item}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
        <InfoTooltip
          side="left"
          label="About Music & Chords (Stage)"
          content="Controls Stage Confidence chord charts, key transposition, capo, and tempo. Lyrics-only slides are unaffected."
        />
      </div>

      {isOpen ? (
        <div
          id={contentId}
          role="region"
          aria-label="Music & Chords (Stage)"
          className="grid grid-cols-2 md:grid-cols-4 gap-sm p-sm border-t border-border-subtle"
        >
          <div className="flex flex-col gap-2xs">
            <Label className="text-[10px] font-semibold text-text-secondary">
              Concert / original
            </Label>
            <Select
              value={meta.originalKey ?? '__unset__'}
              onValueChange={(value) =>
                onDispatch({
                  type: 'set_original_key',
                  originalKey: value === '__unset__' ? null : value
                })
              }
            >
              <SelectTrigger aria-label="Original concert key" className="h-8 text-xs">
                <SelectValue placeholder="Unset" />
              </SelectTrigger>
              <SelectContent>
                {KEY_OPTIONS.map((k) => (
                  <SelectItem key={`orig-${k || 'none'}`} value={k || '__unset__'}>
                    {k || 'Unset'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2xs">
            <Label className="text-[10px] font-semibold text-text-secondary">Default key</Label>
            <Select
              value={meta.defaultKey ?? '__unset__'}
              onValueChange={(value) =>
                onDispatch({
                  type: 'set_default_key',
                  defaultKey: value === '__unset__' ? null : value
                })
              }
            >
              <SelectTrigger aria-label="Default concert key" className="h-8 text-xs">
                <SelectValue placeholder="Unset" />
              </SelectTrigger>
              <SelectContent>
                {KEY_OPTIONS.map((k) => (
                  <SelectItem key={`def-${k || 'none'}`} value={k || '__unset__'}>
                    {k || 'Unset'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2xs">
            <Label className="text-[10px] font-semibold text-text-secondary">
              Display (concert)
            </Label>
            <Select
              value={projection.displayKey ?? '__follow__'}
              onValueChange={(value) =>
                onProjectionChange({
                  ...projection,
                  displayKey: value === '__follow__' ? null : value
                })
              }
            >
              <SelectTrigger aria-label="Display concert key" className="h-8 text-xs">
                <SelectValue placeholder="Follow default" />
              </SelectTrigger>
              <SelectContent>
                {KEY_OPTIONS.map((k) => (
                  <SelectItem key={`disp-${k || 'none'}`} value={k || '__follow__'}>
                    {k || 'Follow default'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2xs">
            <Label className="text-[10px] font-semibold text-text-secondary">Capo (frets)</Label>
            <Input
              aria-label="Capo frets"
              type="number"
              min={0}
              max={12}
              value={String(projection.capo)}
              onChange={(e) =>
                onProjectionChange({
                  ...projection,
                  capo: Math.max(0, Math.min(12, Number(e.target.value) || 0))
                })
              }
              className="h-8"
            />
          </div>

          <div className="flex flex-col gap-2xs">
            <Label className="text-[10px] font-semibold text-text-secondary">Tempo (BPM)</Label>
            <Input
              aria-label="Tempo BPM"
              type="number"
              min={0}
              value={meta.tempoBpm == null ? '' : String(meta.tempoBpm)}
              onChange={(e) => {
                const raw = e.target.value.trim()
                onDispatch({
                  type: 'set_tempo_bpm',
                  tempoBpm: raw === '' ? null : Math.max(0, Number(raw) || 0)
                })
              }}
              className="h-8"
            />
          </div>

          <div className="flex flex-col gap-2xs">
            <Label className="text-[10px] font-semibold text-text-secondary">Time signature</Label>
            <Input
              aria-label="Time signature"
              value={meta.timeSignature ?? ''}
              placeholder="4/4"
              onChange={(e) =>
                onDispatch({
                  type: 'set_time_signature',
                  timeSignature: e.target.value.trim() || null
                })
              }
              className="h-8"
            />
          </div>

          <div className="flex flex-col gap-2xs">
            <Label className="text-[10px] font-semibold text-text-secondary">Notation</Label>
            <Select
              value={projection.notationSystem}
              onValueChange={(value) =>
                onProjectionChange({
                  ...projection,
                  notationSystem: value as SongEditorProjectionState['notationSystem']
                })
              }
            >
              <SelectTrigger aria-label="Chord notation system" className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="letter">Letter</SelectItem>
                <SelectItem value="nashville">Nashville</SelectItem>
                <SelectItem value="roman">Roman</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2xs">
            <Label className="text-[10px] font-semibold text-text-secondary">Enharmonic</Label>
            <Select
              value={projection.enharmonicPrefer ?? '__auto__'}
              onValueChange={(value) =>
                onProjectionChange({
                  ...projection,
                  enharmonicPrefer: value === '__auto__' ? null : (value as '#' | 'b')
                })
              }
            >
              <SelectTrigger aria-label="Enharmonic preference" className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__auto__">Auto</SelectItem>
                <SelectItem value="#">Sharps</SelectItem>
                <SelectItem value="b">Flats</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}
    </div>
  )
}
