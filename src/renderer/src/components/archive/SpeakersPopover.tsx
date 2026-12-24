import { participantDisplayLabelSchema } from '../../../../shared/speakerIdentity'
import type { ReviewClusterIdentityInput } from '../../../../shared/speakerIdentity'
import { PersonPickerDialog } from '../serviceReview/PersonPickerDialog'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Users, X } from '@phosphor-icons/react'
import { VoiceSplitReview, type VoiceSplitContext } from './VoiceSplitReview'
import type { SpeakerDisplay } from '../serviceReview/speakerDisplay'
import { Button, Input } from '../ui'
import type { SpeakerCluster } from '../../../../shared/speakerDiarization'
import {
  formatSpeakerClusterLabel,
  speakerClusterColour
} from '../serviceReview/speakerClusterColour'

export interface SpeakersPopoverProps {
  voiceSplit?: VoiceSplitContext
  hasTranscript: boolean
  turns: SpeakerDisplay['turns']
  hasGroup: boolean
  clusters: readonly SpeakerCluster[]
  /** Resolved display name per clusterId (from speakerIdentity participants). */
  clusterDisplayNames: ReadonlyMap<string, string>
  labels: SpeakerDisplay['labels']
  identities: SpeakerDisplay['identities']
  onReviewIdentity?: (
    clusterId: string,
    change: ReviewClusterIdentityInput['change']
  ) => Promise<boolean>
  onMergeClusters: (sourceClusterId: string, targetClusterId: string) => Promise<void>
}

/**
 * Compact Speakers (N) popover listing unique voice clusters only (VRS-423).
 * Real names are persisted via `speakerIdentity` — never via anonymous cluster labels.
 */
export function SpeakersPopover({
  voiceSplit,
  hasTranscript,
  turns,
  hasGroup,
  clusters,
  clusterDisplayNames,
  labels,
  identities,
  onReviewIdentity,
  onMergeClusters
}: SpeakersPopoverProps): React.ReactElement | null {
  const [open, setOpen] = useState(false)
  const [picker, setPicker] = useState<{
    id: string
    label: string
    personId: string | null
    review: NonNullable<SpeakersPopoverProps['onReviewIdentity']>
  } | null>(null)
  const [splitId, setSplitId] = useState<string | null>(null)
  const eligible = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { turn, named } of turns) {
      const id = turn.speakerClusterId
      if (
        !id ||
        named ||
        turn.source !== 'auto' ||
        turn.notes != null ||
        turn.overlap ||
        turn.startServiceUs == null ||
        turn.endServiceUs == null ||
        turn.endServiceUs - turn.startServiceUs < 1_500_000
      )
        continue
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return counts
  }, [turns])
  const selected = clusters.find((c) => c.id === splitId)
  const trigger = useRef<HTMLButtonElement>(null)
  const closeControl = useRef<HTMLButtonElement>(null)
  const close = (): void => {
    trigger.current?.focus({ preventScroll: true })
    setSplitId(null)
    setEditingId(null)
    setOpen(false)
  }
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open || picker) return
    const onPointerDown = (e: MouseEvent): void => {
      if (!containerRef.current?.contains(e.target as Node)) close()
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, picker])

  if (!hasGroup && clusters.length === 0) return null

  const startEdit = (cluster: SpeakerCluster): void => {
    setEditingId(cluster.id)
    setDraftName(clusterDisplayNames.get(cluster.id) ?? '')
  }

  const invalidName =
    !!draftName.trim() && !participantDisplayLabelSchema.safeParse(draftName.trim()).success
  const commitRename = async (clusterId: string): Promise<void> => {
    const trimmed = draftName.trim()
    if (invalidName || !trimmed || busyId || !onReviewIdentity) return
    setBusyId(clusterId)
    try {
      if (await onReviewIdentity(clusterId, { kind: 'name', displayLabel: trimmed })) {
        closeControl.current?.focus({ preventScroll: true })
        setEditingId(null)
      }
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div ref={containerRef} className="relative" data-emergency-shortcuts-only>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        ref={trigger}
        data-testid="speakers-popover-trigger"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="gap-1.5 rounded-full border border-border-subtle bg-background-elevated px-2.5 text-[11px] font-medium text-text-secondary hover:text-text-primary"
      >
        <Users size={13} />
        <span>{clusters.length ? `Speakers (${clusters.length})` : 'Multiple speakers'}</span>
      </Button>

      {picker && (
        <PersonPickerDialog
          mode="archive"
          key={picker.id}
          isOpen
          speakerLabel={picker.label}
          linkedPersonId={picker.personId}
          onReview={(change) => picker.review(picker.id, change)}
          onClose={() => setPicker(null)}
        />
      )}
      {open && (
        <div
          className="absolute right-0 top-full z-30 mt-1.5 max-h-[45vh] w-72 overflow-y-auto rounded-lg border border-border-subtle bg-background-elevated p-sm shadow-lg"
          data-testid="speakers-popover"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-text-primary">
              Voices in this service
            </span>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              ref={closeControl}
              aria-label="Close speakers menu"
              onClick={close}
              className="h-5 w-5 p-0"
            >
              <X size={12} />
            </Button>
          </div>
          {selected && voiceSplit ? (
            <VoiceSplitReview
              {...voiceSplit}
              clusterId={selected.id}
              label={formatSpeakerClusterLabel(selected.label)}
              focusMenu={() => closeControl.current?.focus({ preventScroll: true })}
              dismiss={() => {
                closeControl.current?.focus({ preventScroll: true })
                setSplitId(null)
              }}
            />
          ) : (
            <>
              <ul className="flex flex-col gap-1.5">
                {hasGroup && (
                  <li className="text-[11px] text-text-secondary">
                    <strong>Multiple speakers</strong> · Overlapping voices cannot be named
                    individually.
                  </li>
                )}
                {clusters.map((cluster, idx) => {
                  const display = labels.get(cluster.id) ?? formatSpeakerClusterLabel(cluster.label)
                  const personId = identities.get(cluster.id)?.personId ?? null
                  const isEditing = editingId === cluster.id
                  const otherClusters = clusters.filter((c) => c.id !== cluster.id)
                  return (
                    <li
                      key={cluster.id}
                      className="flex flex-col gap-1 rounded-md border border-border-subtle bg-background-primary/60 px-2 py-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: speakerClusterColour(idx) }}
                        />
                        {isEditing ? (
                          <div className="flex flex-1 items-center gap-1">
                            <Input
                              aria-label="Name for this service"
                              maxLength={120}
                              disabled={!!busyId}
                              value={draftName}
                              autoFocus
                              placeholder="e.g. Pastor Chris"
                              onChange={(e) => setDraftName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.repeat)
                                  void commitRename(cluster.id)
                                if (e.key === 'Escape') setEditingId(null)
                              }}
                              className="h-6 flex-1 text-[11px]"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              disabled={!!busyId || invalidName || !draftName.trim()}
                              aria-label="Save speaker name"
                              onClick={() => void commitRename(cluster.id)}
                              className="h-6 w-6 p-0"
                            >
                              <Check size={12} />
                            </Button>
                          </div>
                        ) : (
                          <>
                            <span
                              title={display}
                              className="min-w-0 flex-1 text-xs font-medium text-text-primary [overflow-wrap:anywhere]"
                            >
                              {display}
                            </span>
                            {personId && (
                              <span
                                className="text-[11px] text-text-secondary"
                                data-testid={'linked-person-' + cluster.id}
                              >
                                Linked
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      {!isEditing && onReviewIdentity && (
                        <div className="flex flex-wrap gap-1">
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            disabled={!!busyId}
                            aria-label={'Service name for ' + display}
                            data-testid={'name-speaker-' + cluster.id}
                            onClick={() => startEdit(cluster)}
                          >
                            Service name
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            disabled={!!busyId}
                            aria-label={
                              (personId ? 'Manage link for ' : 'Link person to ') + display
                            }
                            data-testid={'link-speaker-' + cluster.id}
                            onClick={() =>
                              setPicker({
                                id: cluster.id,
                                label: display,
                                personId,
                                review: onReviewIdentity
                              })
                            }
                          >
                            {personId ? 'Manage link' : 'Link person'}
                          </Button>
                          {voiceSplit && !clusterDisplayNames.has(cluster.id) && (
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              data-testid={'preview-voice-split-' + cluster.id}
                              aria-label={'Preview split for ' + display}
                              disabled={!!busyId || (eligible.get(cluster.id) ?? 0) < 4}
                              onClick={() => {
                                setEditingId(null)
                                setSplitId(cluster.id)
                              }}
                            >
                              Preview split
                            </Button>
                          )}
                        </div>
                      )}
                      {isEditing && invalidName && (
                        <p role="alert" className="text-xs text-action-danger">
                          That name is reserved for automatic labels. Choose a different name.
                        </p>
                      )}
                      {isEditing && (
                        <p className="text-xs text-text-secondary">
                          Only this service name changes.
                          {personId ? ' The person stays linked.' : ''}
                        </p>
                      )}
                      {otherClusters.length > 0 && !isEditing && (
                        <div className="flex flex-wrap items-center gap-1 pl-4">
                          <span className="text-[9px] text-text-muted">Merge into:</span>
                          {otherClusters.map((target) => {
                            const targetLabel =
                              labels.get(target.id) ?? formatSpeakerClusterLabel(target.label)
                            return (
                              // eslint-disable-next-line no-restricted-syntax -- vrs-103: custom-styled Service Review control
                              <button
                                key={target.id}
                                aria-label={'Merge ' + display + ' into ' + targetLabel}
                                type="button"
                                disabled={!!busyId}
                                onClick={() => {
                                  setBusyId(cluster.id)
                                  void onMergeClusters(cluster.id, target.id).finally(() =>
                                    setBusyId(null)
                                  )
                                }}
                                className="max-w-full [overflow-wrap:anywhere] rounded border border-border-subtle px-1.5 py-[1px] text-[11px] text-text-secondary hover:bg-background-secondary hover:text-text-primary"
                              >
                                {targetLabel}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
              {voiceSplit && clusters.length > 0 && (
                <p className="mt-2 text-[10px] text-text-secondary">
                  Preview requires an unnamed speaker with at least four unedited solo turns of 1.5
                  seconds or longer.
                </p>
              )}
              {hasTranscript && clusters.length > 0 && (
                <p className="mt-2 text-[10px] text-text-muted">
                  Hover a single-speaker line to split a new speaker from that point forward.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
