import { useEffect, useState } from 'react'
import {
  ASR_PACK_IDS,
  ASR_PACKS,
  isAsrPackId,
  type AsrPackStatus
} from '../../../../../shared/transcription/modelPacks'
import {
  isLiveTranscriptionBackendId,
  type LiveTranscriptionBackendId
} from '../../../../../shared/transcription'
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui'
import { SettingsFieldLabel } from './SettingsSectionChrome'

const labels: Record<LiveTranscriptionBackendId, string> = {
  'zipformer-en': 'English · Follow performance mode',
  'moonshine-base': 'English · Moonshine Base',
  'nemotron-en': 'English · Quality (Nemotron)',
  'nemotron-multi': 'Multilingual · Streaming (Nemotron)',
  'qwen-mixed': 'English–Mandarin · Utterance end (Qwen)',
  'parakeet-tdt-en': 'English · High Accuracy (Parakeet TDT)'
}

export function AsrModelControl({
  backend,
  onChange
}: {
  backend: LiveTranscriptionBackendId
  onChange: (backend: LiveTranscriptionBackendId) => void
}): React.JSX.Element {
  const [selected, setSelected] = useState(backend)
  const [packs, setPacks] = useState<AsrPackStatus[]>([])
  const [installing, setInstalling] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    const refresh = async (): Promise<void> => {
      try {
        const response = await window.api?.transcription?.listPacks?.()
        if (!mounted || !response) return
        if (!response.success || !response.data)
          throw new Error(response.error?.message ?? 'Could not read installed models')
        setPacks(response.data)
        if (installing || response.data.some((pack) => pack.progress !== null))
          timer = setTimeout(() => void refresh(), 1000)
      } catch (reason) {
        if (mounted) setError(reason instanceof Error ? reason.message : String(reason))
      }
    }
    void refresh()
    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [installing])
  const pack = packs.find((entry) => entry.id === selected)
  const needsDownload = isAsrPackId(selected) && !pack?.installed
  const activate = async (): Promise<void> => {
    if (!isAsrPackId(selected)) return
    setInstalling(true)
    setError('')
    try {
      const result = await window.api.transcription.installPack(selected)
      if (!result.success || !result.data)
        throw new Error(result.error?.message ?? 'Model download failed')
      setPacks(result.data)
      onChange(selected)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setInstalling(false)
    }
  }
  return (
    <>
      <SettingsFieldLabel
        label="Live transcription model"
        tooltip="Choose the spoken language and response speed. Optional models run on this computer."
      />
      <Select
        value={selected}
        disabled={installing}
        onValueChange={(value) => {
          if (!isLiveTranscriptionBackendId(value)) return
          setSelected(value)
          setError('')
          if (!isAsrPackId(value) || packs.some((entry) => entry.id === value && entry.installed))
            onChange(value)
        }}
      >
        <SelectTrigger
          size="sm"
          className="mt-2xs max-w-sm"
          aria-label="Live transcription model"
          data-testid="live-transcription-backend-select"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(['zipformer-en', ...ASR_PACK_IDS, 'moonshine-base'] as const).map((id) => (
            <SelectItem key={id} value={id}>
              {labels[id]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selected === 'zipformer-en' && (
        <p className="text-xs text-text-secondary">
          Balanced and Low Power use bundled Zipformer. Quality uses Nemotron English when its
          optional pack is installed.
        </p>
      )}
      {selected === 'nemotron-multi' && (
        <p className="text-xs text-text-secondary">
          Detects the language as people speak. Evaluated on French, Spanish, Mandarin and
          English–Mandarin speech.
        </p>
      )}
      {selected === 'qwen-mixed' && (
        <p className="text-xs text-text-secondary">
          Captions and suggestions update after each speech segment, up to 30 seconds.
        </p>
      )}
      {selected === 'parakeet-tdt-en' && (
        <div className="space-y-0.5 text-xs text-text-secondary">
          <p>{ASR_PACKS['parakeet-tdt-en'].operatorNote}</p>
          {ASR_PACKS['parakeet-tdt-en'].attribution && (
            <p className="text-[11px] text-text-muted">
              {ASR_PACKS['parakeet-tdt-en'].attribution}
              {pack ? ` · ${Math.ceil(pack.bytes / 1048576)} MiB` : ''}
            </p>
          )}
        </div>
      )}
      {needsDownload && (
        <div className="mt-xs flex flex-wrap items-center gap-xs">
          <Button
            size="sm"
            variant="secondary"
            disabled={installing || !pack}
            onClick={() => void activate()}
          >
            {installing
              ? `Downloading ${Math.round((pack?.progress ?? 0) * 100)}%`
              : `Download and use ${ASR_PACKS[selected].label}${pack ? ' (' + Math.ceil(pack.bytes / 1048576) + ' MiB)' : ''}`}
          </Button>
          <span className="text-xs text-text-secondary">Current selection · {labels[backend]}</span>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-status-danger">
          {error}
        </p>
      )}
    </>
  )
}
