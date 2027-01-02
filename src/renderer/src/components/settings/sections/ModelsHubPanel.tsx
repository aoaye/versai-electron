import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { DownloadSimple, Trash } from '@phosphor-icons/react'
import decisionManifest from '../../../../../shared/structuredGeneration/manifests/decision-manifest.v1.json'
import type { AsrPackId, AsrPackStatus } from '../../../../../shared/transcription/modelPacks'
import type { StructuredGenerationModelSnapshot } from '../../../../../shared/structuredGeneration/ipcTypes'
import type { RetrievalModelSnapshot } from '../../../../../shared/types'
import type { RecordingTools, YtDlpStatus } from '../../../../../shared/recordingLink'
import { Badge, Button, Modal, useToast } from '../../ui'
import { SettingsGroup } from './SettingsSectionChrome'

const SLM_LABELS: Record<string, { title: string; description: string; bytes: number }> = {
  'granite-4.0-h-1b': {
    title: 'Granite 4.0 H-1B (Service Review & Authoring)',
    description: 'Local service summaries, study guides, tags, copy-edit, and checks.',
    bytes: 901_162_208
  },
  [decisionManifest.transcriptCleanup.modelId]: {
    title: 'Spokenly Cleanup 1 (Transcript Cleanup)',
    description: 'Optional post-service transcript punctuation and cleanup.',
    bytes: decisionManifest.transcriptCleanup.packageBytes
  }
}

const ASR_LABELS: Record<AsrPackId, { title: string; description: string }> = {
  'nemotron-en': {
    title: 'Standard English (Nemotron 0.6B)',
    description: 'Low-latency streaming live transcription for English.'
  },
  'nemotron-multi': {
    title: 'Multilingual Streaming (Nemotron 3.5)',
    description: 'Streaming live transcription with auto-detect across 28 languages.'
  },
  'parakeet-tdt-en': {
    title: 'High Accuracy English (Parakeet TDT 0.6B)',
    description: 'High-accuracy English phrase-by-phrase and second-pass recognition.'
  }
}

const EMBEDDING_LABELS: Record<string, { title: string; description: string; bytes: number }> = {
  'accurate-embeddinggemma-300m': {
    title: 'Accurate & Multilingual (EmbeddingGemma 300M)',
    description:
      'Stronger English paraphrase matching (93.3% R@3) and multilingual scripture search.',
    bytes: 346_864_693
  }
}

interface PendingRemove {
  kind: 'slm' | 'asr' | 'retrieval'
  id: string
  title: string
  bytes: number
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 MB'
  const gib = 1024 * 1024 * 1024
  if (bytes >= gib) return `${(bytes / gib).toFixed(2)} GB`
  return `${Math.round(bytes / (1024 * 1024))} MB`
}

export function ModelsHubPanel(): React.ReactElement {
  const { toast } = useToast()
  const [asrPacks, setAsrPacks] = useState<AsrPackStatus[]>([])
  const [slmSnapshot, setSlmSnapshot] = useState<StructuredGenerationModelSnapshot | null>(null)
  const [retrievalSnapshot, setRetrievalSnapshot] = useState<RetrievalModelSnapshot | null>(null)
  const [ytDlp, setYtDlp] = useState<YtDlpStatus | null>(null)
  const [ocrTools, setOcrTools] = useState<RecordingTools | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingRemove, setPendingRemove] = useState<PendingRemove | null>(null)
  const [slmProgress, setSlmProgress] = useState<{
    modelId: string
    phase: string
    progress: number
  } | null>(null)

  const refreshAll = useCallback(async (isActive?: () => boolean) => {
    try {
      const [asrRes, slmRes, retRes, ytRes, toolsRes] = await Promise.all([
        window.api?.transcription?.listPacks?.(),
        window.api?.structuredGeneration?.listModels?.(),
        window.api?.retrieval?.listModels?.(),
        window.api?.ytDlpStatus?.().catch(() => null),
        window.api?.recordingTools?.().catch(() => null)
      ])
      if (isActive && !isActive()) return
      if (asrRes?.success && Array.isArray(asrRes.data)) setAsrPacks(asrRes.data)
      if (slmRes?.success && slmRes.data) setSlmSnapshot(slmRes.data)
      if (retRes?.success && retRes.data) setRetrievalSnapshot(retRes.data)
      if (ytRes) setYtDlp(ytRes)
      if (toolsRes) setOcrTools(toolsRes)
      setLoadError(null)
    } catch (err) {
      if (isActive && !isActive()) return
      setLoadError(err instanceof Error ? err.message : 'Could not load local model status.')
    } finally {
      if (!isActive || isActive()) setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => refreshAll(() => active))
    const unsub = window.api?.structuredGeneration?.onInstallProgress?.((evt) => {
      if (!active) return
      setSlmProgress({ modelId: evt.modelId, phase: evt.phase, progress: evt.progress })
      if (evt.phase === 'installed' || evt.phase === 'active' || evt.phase === 'error') {
        void refreshAll(() => active)
      }
    })
    return () => {
      active = false
      unsub?.()
    }
  }, [refreshAll])

  const slmEntries = useMemo(
    () => (slmSnapshot?.models ?? []).filter((m) => m.runtime === 'llama-cpp-gguf'),
    [slmSnapshot]
  )

  const optionalRetrievalEntries = useMemo(
    () =>
      (retrievalSnapshot?.models ?? []).filter((m) =>
        Object.hasOwn(EMBEDDING_LABELS, m.manifest.id)
      ),
    [retrievalSnapshot]
  )

  const totalInstalledBytes = useMemo(() => {
    const asrBytes = asrPacks.filter((p) => p.installed).reduce((sum, p) => sum + p.bytes, 0)
    const slmBytes = slmEntries
      .filter((m) => m.installed)
      .reduce((sum, m) => sum + (SLM_LABELS[m.modelId]?.bytes ?? 0), 0)
    const retBytes = optionalRetrievalEntries
      .filter((m) => m.modelInstalled)
      .reduce((sum, m) => sum + (EMBEDDING_LABELS[m.manifest.id]?.bytes ?? 0), 0)
    return asrBytes + slmBytes + retBytes
  }, [asrPacks, slmEntries, optionalRetrievalEntries])

  const handleInstallAsr = async (id: AsrPackId): Promise<void> => {
    setBusyId(id)
    try {
      const res = await window.api?.transcription?.installPack?.(id)
      if (!res?.success) {
        toast(res?.error?.message ?? 'Could not download transcription model.', 'warning')
        return
      }
      if (res.data) setAsrPacks(res.data)
      toast('Transcription model downloaded', 'success')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Could not download transcription model.',
        'warning'
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleRemoveAsr = async (id: AsrPackId): Promise<void> => {
    setBusyId(id)
    try {
      const res = await window.api?.transcription?.removePack?.(id)
      if (!res?.success) {
        toast(res?.error?.message ?? 'Could not remove transcription model.', 'warning')
        return
      }
      if (res.data) setAsrPacks(res.data)
      toast('Transcription model removed — disk space freed', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove transcription model.', 'warning')
    } finally {
      setBusyId(null)
    }
  }

  const handleSlmAction = async (modelId: string, installed: boolean): Promise<void> => {
    setBusyId(modelId)
    try {
      const res = installed
        ? await window.api?.structuredGeneration?.activateModel?.(modelId)
        : await window.api?.structuredGeneration?.installModel?.(modelId)
      if (!res?.success) {
        toast(res?.error?.message ?? 'Could not update local AI model.', 'warning')
        return
      }
      if (!installed && modelId !== decisionManifest.transcriptCleanup.modelId) {
        const activateRes = await window.api?.structuredGeneration?.activateModel?.(modelId)
        if (!activateRes?.success) {
          await refreshAll()
          toast(
            activateRes?.error?.message ??
              `Downloaded ${modelId}, but could not activate it automatically.`,
            'warning'
          )
          return
        }
      }
      await refreshAll()
      toast(installed ? `Activated ${modelId}` : `Downloaded ${modelId}`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update local AI model.', 'warning')
    } finally {
      setBusyId(null)
    }
  }

  const handleDisableSlm = async (modelId: string): Promise<void> => {
    setBusyId(modelId)
    try {
      const res = await window.api?.structuredGeneration?.activateModel?.('deterministic-parser')
      if (!res?.success) {
        toast(res?.error?.message ?? 'Could not switch back to built-in parser.', 'warning')
        return
      }
      await refreshAll()
      toast(`Disabled ${modelId} (files kept on disk)`, 'info')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Could not switch back to built-in parser.',
        'warning'
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleRemoveSlm = async (modelId: string): Promise<void> => {
    setBusyId(modelId)
    try {
      const res = await window.api?.structuredGeneration?.removeModel?.(modelId)
      if (!res?.success) {
        toast(res?.error?.message ?? 'Could not remove local AI model.', 'warning')
        return
      }
      if (res.data) setSlmSnapshot(res.data)
      toast(`Removed ${modelId} — disk space freed`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove local AI model.', 'warning')
    } finally {
      setBusyId(null)
    }
  }

  const handleRetrievalAction = async (modelId: string, installed: boolean): Promise<void> => {
    setBusyId(modelId)
    try {
      const res = installed
        ? await window.api?.retrieval?.activateModel?.(modelId)
        : await window.api?.retrieval?.installModel?.(modelId)
      if (!res?.success) {
        toast(res?.error?.message ?? 'Could not update scripture search model.', 'warning')
        return
      }
      if (!installed) {
        const activateRes = await window.api?.retrieval?.activateModel?.(modelId)
        if (!activateRes?.success) {
          await refreshAll()
          toast(
            activateRes?.error?.message ??
              `Installed ${modelId}, but could not activate it automatically.`,
            'warning'
          )
          return
        }
      }
      await refreshAll()
      toast(installed ? `Activated ${modelId}` : `Enabled ${modelId}`, 'success')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Could not update scripture search model.',
        'warning'
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleRemoveRetrieval = async (modelId: string): Promise<void> => {
    setBusyId(modelId)
    try {
      const res = await window.api?.retrieval?.removeModel?.(modelId)
      if (!res?.success) {
        toast(res?.error?.message ?? 'Could not remove scripture search model.', 'warning')
        return
      }
      if (res.data) setRetrievalSnapshot(res.data)
      toast(`Removed ${modelId} — fell back to built-in Arctic Embed S`, 'success')
    } catch (err) {
      toast(
        err instanceof Error ? err.message : 'Could not remove scripture search model.',
        'warning'
      )
    } finally {
      setBusyId(null)
    }
  }

  const confirmRemove = async (): Promise<void> => {
    if (!pendingRemove) return
    const target = pendingRemove
    setPendingRemove(null)
    if (target.kind === 'slm') {
      await handleRemoveSlm(target.id)
    } else if (target.kind === 'retrieval') {
      await handleRemoveRetrieval(target.id)
    } else {
      await handleRemoveAsr(target.id as AsrPackId)
    }
  }

  return (
    <SettingsGroup visible>
      <div
        id="local-ai-assistant"
        data-settings-row="local-ai-assistant"
        className="flex flex-col gap-sm rounded-md border border-border-subtle bg-background-field p-sm"
        data-testid="settings-ai-models-hub"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-xs">
          <div>
            <h3 className="text-xs font-semibold text-text-primary">AI Models &amp; Downloads</h3>
            <p className="text-[11px] text-text-secondary">
              Download or remove optional offline models in one place to manage disk space.
            </p>
          </div>
          <Badge variant="neutral" className="text-[10px]" data-testid="ai-models-total-storage">
            {formatBytes(totalInstalledBytes)} used
          </Badge>
        </div>

        {loading && (
          <p className="text-[11px] text-text-muted" role="status">
            Checking installed local models…
          </p>
        )}

        {loadError && (
          <p className="text-[11px] text-status-danger" role="alert">
            {loadError}
          </p>
        )}

        {/* Service Review & Cleanup SLMs */}
        {slmEntries.length > 0 && (
          <div className="flex flex-col gap-2xs">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
              Service Review, Authoring &amp; Cleanup
            </span>
            {slmEntries.map((entry) => {
              const meta = SLM_LABELS[entry.modelId] ?? {
                title: entry.modelId,
                description: 'Optional local AI model.',
                bytes: 0
              }
              const isWorking = busyId === entry.modelId
              const progressPct =
                slmProgress?.modelId === entry.modelId && slmProgress.phase === 'downloading'
                  ? ` (${Math.round(slmProgress.progress * 100)}%)`
                  : ''
              const canActivate = entry.modelId !== decisionManifest.transcriptCleanup.modelId
              return (
                <div
                  key={entry.modelId}
                  className="flex items-center justify-between gap-sm rounded-sm p-2xs hover:bg-background-secondary/60"
                  data-testid={`ai-model-row-${entry.modelId}`}
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="text-xs font-semibold text-text-primary">{meta.title}</span>
                    <span className="text-[10px] text-text-muted">
                      {meta.bytes ? `~${formatBytes(meta.bytes)} · ` : ''}
                      {meta.description}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-xs">
                    {entry.isActive ? (
                      <>
                        <Badge variant="success" className="text-[10px]">
                          Active
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={busyId !== null}
                          onClick={() => void handleDisableSlm(entry.modelId)}
                          aria-label={`Disable ${entry.modelId}`}
                        >
                          Disable
                        </Button>
                      </>
                    ) : entry.installed && !canActivate ? (
                      <Badge variant="neutral" className="text-[10px]">
                        Installed
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        disabled={busyId !== null}
                        isLoading={isWorking}
                        onClick={() => void handleSlmAction(entry.modelId, entry.installed)}
                      >
                        {!entry.installed && <DownloadSimple size={12} className="mr-1" />}
                        {entry.installed ? 'Activate' : `Download${progressPct}`}
                      </Button>
                    )}
                    {entry.installed && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={busyId !== null}
                        aria-label={`Remove ${entry.modelId}`}
                        onClick={() =>
                          setPendingRemove({
                            kind: 'slm',
                            id: entry.modelId,
                            title: meta.title,
                            bytes: meta.bytes
                          })
                        }
                        className="text-text-muted hover:text-action-danger"
                      >
                        <Trash size={12} />
                        <span className="ml-1 text-[10px]">Remove</span>
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Live Transcription Packs */}
        {asrPacks.length > 0 && (
          <div className="flex flex-col gap-2xs border-t border-border-subtle pt-xs">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
              Live Transcription
            </span>
            {asrPacks.map((pack) => {
              const meta = ASR_LABELS[pack.id] ?? { title: pack.id, description: '' }
              const isWorking = busyId === pack.id
              return (
                <div
                  key={pack.id}
                  className="flex items-center justify-between gap-sm rounded-sm p-2xs hover:bg-background-secondary/60"
                  data-testid={`ai-model-row-${pack.id}`}
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="text-xs font-semibold text-text-primary">{meta.title}</span>
                    <span className="text-[10px] text-text-muted">
                      ~{formatBytes(pack.bytes)} · {meta.description}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-xs">
                    {pack.installed ? (
                      <>
                        <Badge variant="success" className="text-[10px]">
                          Installed
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={busyId !== null}
                          aria-label={`Remove ${pack.id}`}
                          onClick={() =>
                            setPendingRemove({
                              kind: 'asr',
                              id: pack.id,
                              title: meta.title,
                              bytes: pack.bytes
                            })
                          }
                          className="text-text-muted hover:text-action-danger"
                        >
                          <Trash size={12} />
                          <span className="ml-1 text-[10px]">Remove</span>
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        disabled={busyId !== null}
                        isLoading={isWorking}
                        onClick={() => void handleInstallAsr(pack.id)}
                      >
                        <DownloadSimple size={12} className="mr-1" />
                        Download
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Scripture Search Embeddings */}
        {optionalRetrievalEntries.length > 0 && (
          <div className="flex flex-col gap-2xs border-t border-border-subtle pt-xs">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
              Scripture Search
            </span>
            {optionalRetrievalEntries.map((entry) => {
              const id = entry.manifest.id
              const meta = EMBEDDING_LABELS[id]
              const isWorking = busyId === id
              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-sm rounded-sm p-2xs hover:bg-background-secondary/60"
                  data-testid={`ai-model-row-${id}`}
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="text-xs font-semibold text-text-primary">{meta.title}</span>
                    <span className="text-[10px] text-text-muted">
                      ~{formatBytes(meta.bytes)} · {meta.description}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-xs">
                    {entry.isActive ? (
                      <Badge variant="success" className="text-[10px]">
                        Active
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        disabled={busyId !== null}
                        isLoading={isWorking}
                        onClick={() => void handleRetrievalAction(id, entry.modelInstalled)}
                      >
                        {!entry.modelInstalled && <DownloadSimple size={12} className="mr-1" />}
                        {entry.modelInstalled ? 'Activate' : 'Download'}
                      </Button>
                    )}
                    {entry.modelInstalled && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={busyId !== null}
                        aria-label={`Remove ${id}`}
                        onClick={() =>
                          setPendingRemove({
                            kind: 'retrieval',
                            id,
                            title: meta.title,
                            bytes: meta.bytes
                          })
                        }
                        className="text-text-muted hover:text-action-danger"
                      >
                        <Trash size={12} />
                        <span className="ml-1 text-[10px]">Remove</span>
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-xs pt-xs border-t border-border-subtle">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
          Lyric Import Tools
        </span>
        <div
          className="flex flex-wrap items-center justify-between gap-sm rounded-md border border-border-subtle bg-background-elevated px-sm py-xs"
          data-testid="models-hub-ocr-row"
        >
          <div className="flex min-w-0 flex-col">
            <span className="text-xs font-semibold text-text-primary">
              {ocrTools?.ocrSource === 'system'
                ? 'On-screen Lyric OCR (System Tesseract)'
                : 'On-screen Lyric OCR (Tesseract WASM · English)'}
            </span>
            <span className="text-[10px] text-text-muted">
              {ocrTools?.ocrSource === 'system'
                ? 'Using system Tesseract OCR fallback on PATH for reading lyrics from video frames.'
                : 'Bundled cross-platform English OCR for reading lyrics from video frames.'}
            </span>
          </div>
          <Badge
            variant={ocrTools ? (ocrTools.ocr ? 'success' : 'warning') : 'default'}
            className="text-[10px]"
          >
            {ocrTools
              ? ocrTools.ocr
                ? ocrTools.ocrSource === 'system'
                  ? 'System Tesseract · Ready'
                  : 'Built-in · Ready'
                : ocrTools.ocrStatus === 'english'
                  ? 'Missing English data'
                  : ocrTools.ocrStatus === 'failed'
                    ? 'Probe failed'
                    : 'Unavailable'
              : 'Checking…'}
          </Badge>
        </div>
        <div
          className="flex flex-wrap items-center justify-between gap-sm rounded-md border border-border-subtle bg-background-elevated px-sm py-xs"
          data-testid="models-hub-ytdlp-row"
        >
          <div className="flex min-w-0 flex-col">
            <span className="text-xs font-semibold text-text-primary">
              yt-dlp (YouTube Lyric Import)
            </span>
            <span className="text-[10px] text-text-muted">
              {ytDlp?.installed
                ? `${ytDlp.source === 'managed' ? 'Managed by VersAI' : 'System PATH'}${ytDlp.version ? ` · v${ytDlp.version}` : ''}${ytDlp.bytes > 0 ? ` · ~${formatBytes(ytDlp.bytes)}` : ''}`
                : 'Optional managed download with SHA-256 verification. No PATH setup required.'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-xs">
            <Button
              type="button"
              variant="secondary"
              size="xs"
              disabled={busyId !== null}
              isLoading={busyId === 'yt-dlp'}
              onClick={() => {
                setBusyId('yt-dlp')
                void (window.api?.installYtDlp?.() ?? Promise.reject(new Error('Unavailable')))
                  .then((next) => {
                    const wasManaged = ytDlp?.source === 'managed'
                    setYtDlp(next)
                    toast(
                      wasManaged
                        ? 'yt-dlp updated and verified.'
                        : 'yt-dlp installed and verified.',
                      'success'
                    )
                  })
                  .catch((err) => {
                    toast(
                      err instanceof Error ? err.message : 'Could not install yt-dlp.',
                      'danger'
                    )
                  })
                  .finally(() => setBusyId(null))
              }}
            >
              <DownloadSimple size={12} className="mr-1" />
              {ytDlp?.source === 'managed' ? 'Update' : 'Install'}
            </Button>
            {ytDlp?.source === 'managed' && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={busyId !== null}
                aria-label="Remove yt-dlp"
                onClick={() => {
                  setBusyId('yt-dlp')
                  void (window.api?.removeYtDlp?.() ?? Promise.reject(new Error('Unavailable')))
                    .then((next) => {
                      setYtDlp(next)
                      toast('Removed managed yt-dlp.', 'info')
                    })
                    .catch((err) => {
                      toast(
                        err instanceof Error ? err.message : 'Could not remove yt-dlp.',
                        'danger'
                      )
                    })
                    .finally(() => setBusyId(null))
                }}
                className="text-text-muted hover:text-action-danger"
              >
                <Trash size={12} />
                <span className="ml-1 text-[10px]">Remove</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      <Modal
        isOpen={Boolean(pendingRemove)}
        onClose={() => setPendingRemove(null)}
        title="Remove local AI model?"
        size="sm"
        footer={
          pendingRemove ? (
            <div className="flex justify-end gap-xs">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPendingRemove(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                data-testid="confirm-remove-model-btn"
                onClick={() => void confirmRemove()}
              >
                Remove model
              </Button>
            </div>
          ) : null
        }
      >
        {pendingRemove && (
          <p className="text-xs text-text-secondary">
            Delete <strong className="text-text-primary">{pendingRemove.title}</strong> to free{' '}
            {pendingRemove.bytes > 0 ? `~${formatBytes(pendingRemove.bytes)}` : 'disk space'}? You
            can download it again later.
          </p>
        )}
      </Modal>
    </SettingsGroup>
  )
}
