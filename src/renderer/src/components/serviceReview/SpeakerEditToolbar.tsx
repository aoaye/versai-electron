import React, { useMemo, useState } from 'react'
import type { SpeakerCluster, SpeakerTurn } from '../../../../shared/speakerDiarization'
import { Button, Input } from '../ui'
import { formatSpeakerClusterLabel } from './speakerClusterColour'

export interface SpeakerEditToolbarProps {
  /** Currently selected turn IDs, in order the reviewer selected them. */
  selectedTurnIds: string[]
  turnsById: Map<string, SpeakerTurn>
  clustersById: Map<string, SpeakerCluster>
  selectedClusterId: string | null
  busy: boolean
  onSplit: (turnId: string, boundaryUs: number) => Promise<void>
  onMerge: (turnIds: string[]) => Promise<void>
  onRelabel: (clusterId: string, label: string) => Promise<void>
  onCorrectBoundary: (
    turnId: string,
    patch: { startServiceUs?: number; endServiceUs?: number }
  ) => Promise<void>
}

/**
 * Split / merge / relabel / correct-boundary controls. Renders only when there
 * is a plausible reviewer action; keeps text idiom rather than icon-only so
 * it's usable without a legend.
 */
export function SpeakerEditToolbar({
  selectedTurnIds,
  turnsById,
  clustersById,
  selectedClusterId,
  busy,
  onSplit,
  onMerge,
  onRelabel,
  onCorrectBoundary
}: SpeakerEditToolbarProps): React.ReactElement {
  const [splitOffsetMs, setSplitOffsetMs] = useState('')
  const [boundaryPatch, setBoundaryPatch] = useState({ startMs: '', endMs: '' })
  const [relabelValue, setRelabelValue] = useState('')

  const selectedTurns = useMemo(
    () =>
      selectedTurnIds.map((id) => turnsById.get(id)).filter((turn): turn is SpeakerTurn => !!turn),
    [selectedTurnIds, turnsById]
  )
  const primaryTurn = selectedTurns[0] ?? null
  const selectedCluster = selectedClusterId ? (clustersById.get(selectedClusterId) ?? null) : null

  const canSplit = !!primaryTurn && selectedTurns.length === 1
  const canMerge = selectedTurns.length >= 2
  const canCorrect = !!primaryTurn && selectedTurns.length === 1
  const canRelabel = !!selectedCluster

  return (
    <div
      className="flex flex-col gap-xs rounded-md border border-border-subtle bg-background-secondary/40 p-xs text-[10px] text-text-secondary"
      data-testid="speaker-edit-toolbar"
      aria-label="Speaker edit toolbar"
    >
      <div className="flex flex-wrap items-center gap-2xs">
        <span className="text-[9px] uppercase tracking-wide text-text-muted">Edit</span>
        <span className="text-text-primary">
          {selectedTurns.length} turn{selectedTurns.length === 1 ? '' : 's'} selected
        </span>
      </div>
      <div className="grid grid-cols-1 gap-xs md:grid-cols-2">
        {/* Split */}
        <div className="flex flex-col gap-2xs rounded-sm border border-border-subtle bg-background/60 p-2xs">
          <label
            className="text-[9px] uppercase tracking-wide text-text-muted"
            htmlFor="speaker-edit-split-ms"
          >
            Split at (ms)
          </label>
          <div className="flex items-center gap-2xs">
            <Input
              id="speaker-edit-split-ms"
              type="number"
              className="w-24 px-2xs py-[2px] text-[10px]"
              placeholder="e.g. 750"
              value={splitOffsetMs}
              onChange={(e) => setSplitOffsetMs(e.target.value)}
              disabled={busy || !canSplit}
              data-testid="speaker-edit-split-ms"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy || !canSplit || splitOffsetMs.length === 0}
              className="h-5 px-2xs text-[9px]"
              onClick={async () => {
                if (!primaryTurn || primaryTurn.startServiceUs == null) return
                const ms = Number.parseInt(splitOffsetMs, 10)
                if (!Number.isFinite(ms) || ms <= 0) return
                const boundaryUs = primaryTurn.startServiceUs + ms * 1000
                await onSplit(primaryTurn.id, boundaryUs)
                setSplitOffsetMs('')
              }}
              aria-label="Split selected turn"
              data-testid="speaker-edit-split-run"
            >
              Split
            </Button>
          </div>
        </div>

        {/* Merge */}
        <div className="flex flex-col gap-2xs rounded-sm border border-border-subtle p-2xs">
          <span className="text-[9px] uppercase tracking-wide text-text-muted">
            Merge selected turns
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !canMerge}
            className="h-5 self-start px-2xs text-[9px]"
            onClick={() => onMerge(selectedTurnIds)}
            aria-label="Merge selected turns"
            data-testid="speaker-edit-merge-run"
          >
            Merge {selectedTurnIds.length}
          </Button>
        </div>

        {/* Relabel */}
        <div className="flex flex-col gap-2xs rounded-sm border border-border-subtle p-2xs">
          <label
            className="text-[9px] uppercase tracking-wide text-text-muted"
            htmlFor="speaker-edit-relabel"
          >
            Relabel cluster{' '}
            {selectedCluster
              ? `(current: ${formatSpeakerClusterLabel(selectedCluster.label)})`
              : ''}
          </label>
          <div className="flex items-center gap-2xs">
            <Input
              id="speaker-edit-relabel"
              type="text"
              className="flex-1 px-2xs py-[2px] text-[10px]"
              placeholder="Speaker A"
              value={relabelValue}
              onChange={(e) => setRelabelValue(e.target.value)}
              disabled={busy || !canRelabel}
              data-testid="speaker-edit-relabel-input"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy || !canRelabel || relabelValue.trim().length === 0}
              className="h-5 px-2xs text-[9px]"
              onClick={async () => {
                if (!selectedCluster) return
                await onRelabel(selectedCluster.id, relabelValue.trim())
                setRelabelValue('')
              }}
              aria-label="Rename cluster"
              data-testid="speaker-edit-relabel-run"
            >
              Rename
            </Button>
          </div>
        </div>

        {/* Boundary correction */}
        <div className="flex flex-col gap-2xs rounded-sm border border-border-subtle p-2xs">
          <span className="text-[9px] uppercase tracking-wide text-text-muted">
            Correct boundary (ms deltas)
          </span>
          <div className="flex items-center gap-2xs">
            <Input
              type="number"
              className="w-20 px-2xs py-[2px] text-[10px]"
              placeholder="+/- start"
              value={boundaryPatch.startMs}
              onChange={(e) => setBoundaryPatch((prev) => ({ ...prev, startMs: e.target.value }))}
              disabled={busy || !canCorrect}
              aria-label="Start boundary delta ms"
              data-testid="speaker-edit-boundary-start"
            />
            <Input
              type="number"
              className="w-20 px-2xs py-[2px] text-[10px]"
              placeholder="+/- end"
              value={boundaryPatch.endMs}
              onChange={(e) => setBoundaryPatch((prev) => ({ ...prev, endMs: e.target.value }))}
              disabled={busy || !canCorrect}
              aria-label="End boundary delta ms"
              data-testid="speaker-edit-boundary-end"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy || !canCorrect}
              className="h-5 px-2xs text-[9px]"
              onClick={async () => {
                if (!primaryTurn) return
                const startMs = boundaryPatch.startMs
                  ? Number.parseInt(boundaryPatch.startMs, 10)
                  : NaN
                const endMs = boundaryPatch.endMs ? Number.parseInt(boundaryPatch.endMs, 10) : NaN
                const patch: { startServiceUs?: number; endServiceUs?: number } = {}
                if (Number.isFinite(startMs) && primaryTurn.startServiceUs != null) {
                  patch.startServiceUs = primaryTurn.startServiceUs + startMs * 1000
                }
                if (Number.isFinite(endMs) && primaryTurn.endServiceUs != null) {
                  patch.endServiceUs = primaryTurn.endServiceUs + endMs * 1000
                }
                if (patch.startServiceUs === undefined && patch.endServiceUs === undefined) return
                await onCorrectBoundary(primaryTurn.id, patch)
                setBoundaryPatch({ startMs: '', endMs: '' })
              }}
              aria-label="Apply boundary corrections"
              data-testid="speaker-edit-boundary-run"
            >
              Apply
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
