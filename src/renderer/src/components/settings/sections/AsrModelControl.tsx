import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ASR_PACKS,
  type AsrPackId,
  type AsrPackStatus
} from '../../../../../shared/transcription/modelPacks'
import {
  DEFAULT_SPOKEN_LANGUAGE,
  SYSTEM_PERFORMANCE_MODES,
  normalizePerformanceMode,
  normalizeSpokenLanguage,
  resolveTranscriptionStart,
  resolveTranscriptionTierPlan,
  type SystemPerformanceMode
} from '../../../../../shared/transcription'
import type { SpokenLanguage } from '../../../../../shared/transcription/languagePolicy'
import {
  Button,
  Modal,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../../ui'
import { SettingsFieldLabel } from './SettingsSectionChrome'

const TIER_LABELS: Record<SystemPerformanceMode, string> = {
  basic: 'Basic',
  standard: 'Standard',
  high: 'High',
  ultra: 'Ultra'
}

function displayTier(plan: ReturnType<typeof resolveTranscriptionTierPlan>): SystemPerformanceMode {
  if (plan.secondPassPackId) return 'ultra'
  if (plan.primaryBackend === 'zipformer-en') return 'basic'
  if (plan.primaryBackend === 'parakeet-tdt-en') return 'high'
  return 'standard'
}

function describeMode(plan: ReturnType<typeof resolveTranscriptionTierPlan>): string {
  if (plan.secondPassPackId)
    return 'See words as you speak. A second speech model revisits completed phrases and may revise them.'
  switch (plan.primaryBackend) {
    case 'zipformer-en':
      return 'See English words as you speak without downloading a speech pack.'
    case 'parakeet-tdt-en':
      return 'Text appears in segments at speech breaks or during longer stretches of speech.'
    default:
      return 'See words as you speak with the downloaded streaming model.'
  }
}

function modelName(id: 'zipformer-en' | AsrPackId): string {
  return id === 'zipformer-en'
    ? 'Zipformer English (Whisper Tiny finalisation when available)'
    : ASR_PACKS[id].label
}

function encodeLanguageOption(lang: SpokenLanguage): string {
  if (lang.mode === 'auto') return 'auto'
  if (lang.mode === 'mixed') return `mixed:${lang.languages.join('+')}`
  return `fixed:${lang.language}`
}

function selectedLanguageOptionValue(
  lang: SpokenLanguage,
  options: ReadonlyArray<{ value: string }>
): string {
  const exact = encodeLanguageOption(lang)
  if (options.some((opt) => opt.value === exact)) return exact
  if (lang.mode === 'mixed') {
    const bases = new Set(lang.languages.map((code) => code.toLowerCase().split(/[-_]/)[0]))
    if (bases.has('en') && bases.has('zh') && options.some((opt) => opt.value === 'mixed:en+zh')) {
      return 'mixed:en+zh'
    }
  }
  if (lang.mode === 'fixed') {
    const base = lang.language.toLowerCase().split(/[-_]/)[0]
    const baseValue = `fixed:${base}`
    if (options.some((opt) => opt.value === baseValue)) return baseValue
  }
  return 'fixed:en'
}

function decodeLanguageOption(value: string): SpokenLanguage {
  if (value === 'auto') return { mode: 'auto' }
  if (value.startsWith('mixed:')) {
    return { mode: 'mixed', languages: value.slice(6).split('+').filter(Boolean) }
  }
  if (value.startsWith('fixed:')) {
    return { mode: 'fixed', language: value.slice(6) || 'en' }
  }
  return DEFAULT_SPOKEN_LANGUAGE
}

function buildLanguageOptions(): Array<{ value: string; label: string }> {
  const display =
    typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames(['en'], { type: 'language' })
      : null
  const nameFor = (code: string): string => {
    try {
      return display?.of(code) ?? code.toUpperCase()
    } catch {
      return code.toUpperCase()
    }
  }
  const otherCodes = ASR_PACKS['nemotron-multi'].capability.languages
    .filter((code) => code !== 'en')
    .map((code) => ({ value: `fixed:${code}`, label: nameFor(code) }))
    .sort((a, b) => a.label.localeCompare(b.label))

  return [
    { value: 'fixed:en', label: 'English' },
    { value: 'auto', label: 'Auto-detect (Multilingual)' },
    { value: 'mixed:en+zh', label: 'English & Mandarin (Mixed)' },
    ...otherCodes
  ]
}

interface PendingConsent {
  tier: SystemPerformanceMode
  spokenLanguage: SpokenLanguage
  missingPackIds: AsrPackId[]
  missingBytes: number
  attributions: readonly string[]
}

export function AsrModelControl({
  tier,
  spokenLanguage,
  onChange
}: {
  tier: SystemPerformanceMode
  spokenLanguage: SpokenLanguage
  onChange: (patch: {
    performanceMode?: SystemPerformanceMode
    spokenLanguage?: SpokenLanguage
  }) => Promise<void> | void
}): React.JSX.Element {
  const activeTier = normalizePerformanceMode(tier, 'basic')
  const activeLanguage = normalizeSpokenLanguage(spokenLanguage)
  const [packs, setPacks] = useState<AsrPackStatus[]>([])
  const [packsLoaded, setPacksLoaded] = useState(false)
  const [consent, setConsent] = useState<PendingConsent | null>(null)
  const [installing, setInstalling] = useState(false)
  const [installStep, setInstallStep] = useState<{
    index: number
    ids: readonly AsrPackId[]
    bytes: number
  } | null>(null)
  const [error, setError] = useState('')
  const mountedRef = useRef(true)
  const stageSeqRef = useRef(0)

  const languageOptions = useMemo(() => buildLanguageOptions(), [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    const refresh = async (): Promise<void> => {
      try {
        const response = await window.api?.transcription?.listPacks?.()
        if (!mounted || !response) return
        if (!response.success || !response.data) {
          throw new Error(response.error?.message ?? 'Could not read installed speech packs')
        }
        setPacks(response.data)
        setPacksLoaded(true)
        if (installing || response.data.some((pack) => pack.progress !== null)) {
          timer = setTimeout(() => void refresh(), 1000)
        }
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

  const packById = useMemo(() => new Map(packs.map((p) => [p.id, p])), [packs])
  const activePlan = useMemo(
    () => resolveTranscriptionTierPlan(activeTier, activeLanguage),
    [activeTier, activeLanguage]
  )

  const missingForPlan = (
    plan: ReturnType<typeof resolveTranscriptionTierPlan>
  ): { missingIds: AsrPackId[]; missingBytes: number } => {
    const missingIds = plan.requiredPackIds.filter((id) => !packById.get(id)?.installed)
    const missingBytes = missingIds.reduce((sum, id) => sum + (packById.get(id)?.bytes ?? 0), 0)
    return { missingIds, missingBytes }
  }

  const activeMissing = packsLoaded
    ? missingForPlan(activePlan)
    : { missingIds: [], missingBytes: 0 }

  const stageChange = async (
    nextTier: SystemPerformanceMode,
    nextLang: SpokenLanguage
  ): Promise<void> => {
    const seq = ++stageSeqRef.current
    setError('')
    const plan = resolveTranscriptionTierPlan(nextTier, nextLang)
    const resolvedTier =
      !plan.supportedByBundledBasic && nextTier === 'basic' ? 'standard' : nextTier
    const finalPlan =
      resolvedTier === nextTier ? plan : resolveTranscriptionTierPlan(resolvedTier, nextLang)

    if (finalPlan.requiredPackIds.length > 0) {
      let currentPackById = packById
      let loaded = packsLoaded
      if (!loaded && typeof window.api?.transcription?.listPacks === 'function') {
        try {
          const response = await window.api.transcription.listPacks()
          if (!mountedRef.current || seq !== stageSeqRef.current) return
          if (!response?.success || !response.data) {
            throw new Error(response?.error?.message ?? 'Could not read installed speech packs')
          }
          setPacks(response.data)
          setPacksLoaded(true)
          currentPackById = new Map(response.data.map((p) => [p.id, p]))
          loaded = true
        } catch (reason) {
          if (mountedRef.current && seq === stageSeqRef.current) {
            setError(reason instanceof Error ? reason.message : String(reason))
          }
          return
        }
      }
      if (loaded) {
        const missingIds = finalPlan.requiredPackIds.filter(
          (id) => !currentPackById.get(id)?.installed
        )
        const missingBytes = missingIds.reduce(
          (sum, id) => sum + (currentPackById.get(id)?.bytes ?? 0),
          0
        )
        if (missingIds.length > 0) {
          setConsent({
            tier: resolvedTier,
            spokenLanguage: nextLang,
            missingPackIds: missingIds,
            missingBytes,
            attributions: finalPlan.attributions
          })
          return
        }
      }
    }

    if (!mountedRef.current || seq !== stageSeqRef.current) return
    void onChange({ performanceMode: resolvedTier, spokenLanguage: nextLang })
  }

  const consentRemainingIds = useMemo(() => {
    if (!consent) return []
    if (!packsLoaded) return consent.missingPackIds
    const remaining = consent.missingPackIds.filter((id) => !packById.get(id)?.installed)
    return remaining.length > 0 ? remaining : consent.missingPackIds
  }, [consent, packsLoaded, packById])

  const consentRemainingBytes = useMemo(() => {
    if (!consent) return 0
    if (!packsLoaded) return consent.missingBytes
    const remaining = consentRemainingIds.reduce(
      (sum, id) => sum + (packById.get(id)?.bytes ?? 0),
      0
    )
    return remaining > 0 ? remaining : consent.missingBytes
  }, [consent, packsLoaded, consentRemainingIds, packById])

  const confirmDownload = async (): Promise<void> => {
    if (!consent) return
    const toInstall = consentRemainingIds
    const snapshotBytes = consentRemainingBytes
    setInstalling(true)
    setError('')
    try {
      let latestPacks = packs
      for (let i = 0; i < toInstall.length; i++) {
        if (!mountedRef.current) return
        setInstallStep({ index: i + 1, ids: toInstall, bytes: snapshotBytes })
        const result = await window.api.transcription.installPack(toInstall[i])
        if (!result.success || !result.data) {
          throw new Error(result.error?.message ?? 'Speech pack download failed')
        }
        latestPacks = result.data
        if (mountedRef.current) setPacks(result.data)
      }
      const allInstalled = toInstall.every((id) =>
        latestPacks.some((p) => p.id === id && p.installed)
      )
      if (!allInstalled) {
        throw new Error('Speech pack verification incomplete. Please try again.')
      }
      const target = { performanceMode: consent.tier, spokenLanguage: consent.spokenLanguage }
      if (!mountedRef.current) return
      setConsent(null)
      await onChange(target)
    } catch (reason) {
      if (mountedRef.current) setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      if (mountedRef.current) {
        setInstalling(false)
        setInstallStep(null)
      }
    }
  }

  const activeProgressPct = useMemo(() => {
    if (!installStep || installStep.ids.length === 0) return 0
    const currentId = installStep.ids[installStep.index - 1]
    const p = currentId ? (packById.get(currentId)?.progress ?? 0) : 0
    return Math.round(((installStep.index - 1 + p) / installStep.ids.length) * 100)
  }, [installStep, packById])

  const modalBytes = installing && installStep ? installStep.bytes : consentRemainingBytes
  const activeFallbackHint = useMemo(() => {
    if (!packsLoaded || activeMissing.missingIds.length === 0) return ''
    const installedSet = new Set<AsrPackId>(packs.filter((p) => p.installed).map((p) => p.id))
    const resolution = resolveTranscriptionStart(activeTier, activeLanguage, installedSet)
    if (!resolution.ok) {
      return 'Download required before starting live transcription in this language.'
    }
    const backend = resolution.value.effectiveBackend
    const label =
      backend === 'parakeet-tdt-en'
        ? TIER_LABELS.high
        : backend === 'zipformer-en'
          ? TIER_LABELS.basic
          : TIER_LABELS.standard
    return `Fallback — ${label} (${modelName(backend)}).`
  }, [packsLoaded, activeMissing.missingIds.length, packs, activeTier, activeLanguage])

  // The saved preference survives a language change. Show the effective route only once.
  const availableModes: readonly SystemPerformanceMode[] =
    activePlan.languageCategory === 'english' ? SYSTEM_PERFORMANCE_MODES : ['standard']
  const modeHint = (mode: SystemPerformanceMode): string => {
    const plan = resolveTranscriptionTierPlan(mode, activeLanguage)
    const description = {
      basic: 'built in',
      standard: 'streaming',
      high: 'phrase by phrase',
      ultra: 'two passes'
    }[mode]
    const missing = missingForPlan(plan)
    const size =
      packsLoaded && missing.missingBytes > 0
        ? ', ' + Math.ceil(missing.missingBytes / 1048576) + ' MiB download'
        : ''
    return description + size
  }
  const visibleMode = displayTier(activePlan)

  return (
    <div className="space-y-sm">
      <div>
        <SettingsFieldLabel
          label="Transcription mode"
          tooltip="Choose when words appear. Built-in streaming is available immediately in English. Other modes need speech packs."
        />
        <Select
          value={visibleMode}
          disabled={installing || availableModes.length === 1}
          onValueChange={(value) => {
            const nextTier = normalizePerformanceMode(value, activeTier)
            if (nextTier !== activeTier) void stageChange(nextTier, activeLanguage)
          }}
        >
          <SelectTrigger
            size="sm"
            className="mt-2xs max-w-sm"
            aria-label="Transcription mode"
            data-testid="live-transcription-backend-select"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {availableModes.map((mode) => (
              <SelectItem key={mode} value={mode}>
                {TIER_LABELS[mode]} ({modeHint(mode)})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="mt-2xs flex flex-wrap items-center gap-sm">
          <p className="text-xs text-text-secondary">{describeMode(activePlan)}</p>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="h-auto p-0 font-medium text-accent-primary hover:bg-transparent hover:underline"
            onClick={() => {
              document.getElementById('local-ai-assistant')?.scrollIntoView({ behavior: 'smooth' })
            }}
          >
            Manage &amp; download models →
          </Button>
        </div>
        {activePlan.languageDegradedFromTier && (
          <p className="mt-3xs text-xs text-text-secondary">
            Streaming is the only mode for this language.
          </p>
        )}
      </div>

      <div>
        <SettingsFieldLabel
          label="Spoken language"
          tooltip="Match the primary language spoken from the platform. Available modes depend on the language."
        />
        <Select
          value={selectedLanguageOptionValue(activeLanguage, languageOptions)}
          disabled={installing}
          onValueChange={(value) => {
            const nextLang = decodeLanguageOption(value)
            void stageChange(activeTier, nextLang)
          }}
        >
          <SelectTrigger
            size="sm"
            className="mt-2xs max-w-sm"
            aria-label="Spoken language"
            data-testid="spoken-language-select"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {languageOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {activeMissing.missingIds.length > 0 && !consent && (
        <div className="mt-xs flex flex-wrap items-center gap-xs">
          <Button
            size="sm"
            variant="secondary"
            disabled={installing}
            onClick={() =>
              setConsent({
                tier:
                  !activePlan.supportedByBundledBasic && activeTier === 'basic'
                    ? 'standard'
                    : activeTier,
                spokenLanguage: activeLanguage,
                missingPackIds: activeMissing.missingIds,
                missingBytes: activeMissing.missingBytes,
                attributions: activePlan.attributions
              })
            }
          >
            Download required pack ({Math.ceil(activeMissing.missingBytes / 1048576)} MiB)
          </Button>
          <span className="text-xs text-text-secondary">{activeFallbackHint}</span>
        </div>
      )}

      <details className="text-xs text-text-secondary">
        <summary className="cursor-pointer">Speech model details</summary>
        <p>
          Selected models —{' '}
          {[activePlan.primaryBackend, activePlan.secondPassPackId]
            .map((id) => (id ? modelName(id) : null))
            .filter(Boolean)
            .join(' + ')}
        </p>
        {activePlan.attributions.map((credit) => (
          <p key={credit}>{credit}</p>
        ))}
      </details>

      {installing && !consent && (
        <div
          className="flex items-center justify-between gap-sm rounded border border-border-subtle bg-background-secondary/50 px-sm py-xs text-xs text-text-secondary"
          role="status"
          data-testid="asr-background-progress"
        >
          <span>
            Downloading speech pack in background…{' '}
            <strong className="text-text-primary tabular-nums">{activeProgressPct}%</strong>
          </span>
        </div>
      )}

      {error && !consent && (
        <p role="alert" className="text-xs text-status-danger">
          {error}
        </p>
      )}

      <Modal
        isOpen={Boolean(consent)}
        onClose={() => {
          setConsent(null)
          if (!installing) setError('')
        }}
        title={`Enable ${consent ? TIER_LABELS[displayTier(resolveTranscriptionTierPlan(consent.tier, consent.spokenLanguage))] : ''}`}
        size="sm"
        footer={
          consent ? (
            <div className="flex justify-end gap-xs">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setConsent(null)
                  if (!installing) setError('')
                }}
              >
                {installing ? 'Hide' : 'Cancel'}
              </Button>
              <Button size="sm" disabled={installing} onClick={() => void confirmDownload()}>
                {installing
                  ? `Downloading ${activeProgressPct}%`
                  : `Download & Enable (${Math.ceil(modalBytes / 1048576)} MiB)`}
              </Button>
            </div>
          ) : null
        }
      >
        {consent && (
          <div className="space-y-xs text-sm text-text-secondary">
            <p>
              This mode requires downloading{' '}
              <strong className="text-text-primary">{Math.ceil(modalBytes / 1048576)} MiB</strong>{' '}
              of offline speech recognition data to your computer.
            </p>
            <p className="text-xs">
              Downloads run once and stay local for offline services. Avoid starting on a metered
              connection if data is limited.
            </p>
            {consent.attributions.length > 0 && (
              <p className="text-[11px] text-text-muted">{consent.attributions.join(' · ')}</p>
            )}
            {error && (
              <p role="alert" className="text-xs text-status-danger">
                {error}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
