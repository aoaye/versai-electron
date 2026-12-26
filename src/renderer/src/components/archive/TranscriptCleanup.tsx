import React, { useEffect, useRef, useState } from 'react'
import { operatorCommandBus } from '../../commands/operatorCommandBus'
import { Button } from '../ui'
import manifest from '../../../../shared/structuredGeneration/manifests/decision-manifest.v1.json'
const { modelId, packageBytes } = manifest.transcriptCleanup
const size = Math.round(packageBytes / (1024 * 1024))

export function CleanupControl({
  source,
  disabled = false,
  refresh,
  onRunning,
  hasCopy = false
}: {
  source?: { serviceRunId: string; id: string }
  disabled?: boolean
  refresh?: () => void
  onRunning?: (running: boolean) => void
  hasCopy?: boolean
}): React.ReactElement {
  const [installed, setInstalled] = useState<boolean | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState<'install' | 'clean' | null>(null)
  const [repair, setRepair] = useState(false)
  const sessionId = source?.id
  const generation = useRef(0)
  const running = useRef(false)
  useEffect(() => {
    const id = ++generation.current
    const api = window.api?.structuredGeneration
    const read = async (): Promise<void> => {
      const result = await api?.listModels?.()
      if (id === generation.current)
        setInstalled(
          result?.data?.models.some((m) => m.modelId === modelId && m.installed) ?? false
        )
    }
    void read().catch(() => {
      if (id === generation.current) {
        setInstalled(false)
        setStatus('Could not check the cleanup model.')
      }
    })
    const off = api?.onInstallProgress?.((e) => {
      if (e.modelId !== modelId) return
      if (e.phase === 'installed') {
        setInstalled(true)
        setStatus('')
        setRepair(false)
      }
      if (e.phase === 'error') setStatus('Download failed. Try again.')
      if (e.phase === 'downloading') setStatus('Downloading ' + Math.round(e.progress * 100) + '%')
    })
    const stop = window.api?.serviceTranscript?.onCleanupProgress?.((e) => {
      if (sessionId === e.sessionId)
        setStatus('Cleaning up ' + e.done + ' of ' + e.total + ' blocks')
    })
    return () => {
      generation.current = id + 1
      off?.()
      stop?.()
      if (running.current && sessionId)
        void window.api.serviceTranscript.cancelCleanup(sessionId).catch(() => {})
      running.current = false
    }
  }, [sessionId])
  const start = async (): Promise<void> => {
    if (busy || disabled) return
    const id = generation.current
    try {
      if (!installed || repair) {
        setBusy('install')
        setStatus('Checking local files…')
        const result = await window.api.structuredGeneration.installModel(modelId)
        if (id !== generation.current) return
        if (!result.success) throw Error(result.error?.message || 'Download failed. Try again.')
        setInstalled(true)
        setRepair(false)
        setStatus(source ? 'Ready to clean up this transcript.' : 'Ready in Service Review.')
        return
      }
      if (!source) return
      running.current = true
      onRunning?.(true)
      setBusy('clean')
      setStatus('Checking the model…')
      const result = await window.api.serviceTranscript.cleanUp(source.serviceRunId, source.id)
      if (id !== generation.current) return
      if (!result.success || !result.data) {
        const message = result.error?.message || 'Could not clean up this transcript.'
        if (message.includes('repair')) setRepair(true)
        throw Error(message)
      }
      const { rejected, changed } = result.data
      setStatus(
        (changed
          ? changed + (changed === 1 ? ' block updated.' : ' blocks updated.')
          : 'No text changes.') +
          (rejected
            ? ' Kept the original wording in ' +
              rejected +
              (rejected === 1 ? ' passage.' : ' passages.')
            : '')
      )
      refresh?.()
    } catch (error) {
      if (id === generation.current)
        setStatus(error instanceof Error ? error.message : 'Cleanup unavailable. Try again.')
    } finally {
      if (id === generation.current) {
        running.current = false
        onRunning?.(false)
        setBusy(null)
      }
    }
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-text-secondary">
      {!source && <span>Transcript cleanup · Spokenly</span>}
      {installed && !source && !repair ? (
        <span>Installed</span>
      ) : (
        <Button
          type="button"
          size="xs"
          variant="secondary"
          disabled={disabled || !!busy || installed === null}
          title="Creates a separate local copy in Service Review. The original stays available."
          onClick={() => void start()}
        >
          {busy === 'clean'
            ? 'Cleaning…'
            : busy === 'install'
              ? 'Installing…'
              : installed === null
                ? 'Checking…'
                : repair
                  ? 'Repair cleanup model'
                  : !installed
                    ? 'Download cleanup model (' + size + ' MiB)'
                    : hasCopy
                      ? 'Run cleanup again'
                      : 'Clean up transcript'}
        </Button>
      )}
      {busy === 'clean' && sessionId && (
        <Button
          size="xs"
          variant="ghost"
          type="button"
          onClick={() =>
            void window.api.serviceTranscript
              .cancelCleanup(sessionId)
              .catch(() => setStatus('Could not cancel cleanup.'))
          }
        >
          Cancel cleanup
        </Button>
      )}
      {status && (
        <span role="status" className="min-w-0 [overflow-wrap:anywhere]">
          {status}
        </span>
      )}
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="h-auto p-0 font-medium text-accent-primary hover:bg-transparent hover:underline"
        onClick={() =>
          void operatorCommandBus.dispatch({
            commandId: 'app.open_settings',
            source: 'ui',
            params: { row: 'local-ai-assistant' }
          })
        }
      >
        Manage models →
      </Button>
    </div>
  )
}
