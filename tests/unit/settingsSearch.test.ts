import {
  resolveSettingsSearch,
  isSettingsRowVisible,
  SETTINGS_SEARCH_INDEX
} from '../../src/renderer/src/components/settings/settingsSearch'

describe('resolveSettingsSearch', () => {
  it('clears filter for empty query', () => {
    expect(resolveSettingsSearch('')).toEqual({ section: null, matchingIds: null })
    expect(resolveSettingsSearch('   ')).toEqual({ section: null, matchingIds: null })
  })

  it('matches by label', () => {
    const result = resolveSettingsSearch('startup')
    expect(result.section).toBe('general')
    expect(result.matchingIds?.has('startup')).toBe(true)
  })

  it('matches OBS, routing, and monitor aliases to outputs-displays', () => {
    const result = resolveSettingsSearch('OBS')
    expect(result.section).toBe('outputs')
    expect(result.matchingIds?.has('outputs-displays')).toBe(true)

    const routing = resolveSettingsSearch('routing')
    expect(routing.section).toBe('outputs')
    expect(routing.matchingIds?.has('outputs-displays')).toBe(true)

    const monitor = resolveSettingsSearch('monitor')
    expect(monitor.section).toBe('outputs')
    expect(monitor.matchingIds?.has('outputs-displays')).toBe(true)
  })

  it('matches chroma / green screen aliases', () => {
    const chroma = resolveSettingsSearch('chroma')
    expect(chroma.section).toBe('outputs')
    expect(chroma.matchingIds?.has('outputs-displays')).toBe(true)

    const green = resolveSettingsSearch('green screen')
    expect(green.section).toBe('outputs')
    expect(green.matchingIds?.has('outputs-displays')).toBe(true)
  })

  it('matches diagnostics keywords', () => {
    const result = resolveSettingsSearch('ffmpeg')
    expect(result.section).toBe('diagnostics')
    expect(result.matchingIds?.has('system-diagnostics')).toBe(true)
  })

  it('returns empty matching set when nothing matches', () => {
    const result = resolveSettingsSearch('zzzz-no-such-setting')
    expect(result.section).toBeNull()
    expect(result.matchingIds).toEqual(new Set())
  })

  it('prefers the section with the most matches', () => {
    const result = resolveSettingsSearch('bible')
    expect(result.section).toBe('scripture')
    expect(result.matchingIds?.has('bible-translations')).toBe(true)
  })

  it('matches church logo branding keywords', () => {
    const result = resolveSettingsSearch('church logo')
    expect(result.section).toBe('branding')
    expect(result.matchingIds?.has('church-logo')).toBe(true)
  })

  it('matches presentation font keywords under presentation', () => {
    const result = resolveSettingsSearch('presentation font')
    expect(result.section).toBe('presentation')
    expect(result.matchingIds?.has('default-presentation-font')).toBe(true)
  })

  it('matches output aspect ratio keywords under outputs and removes stage-messages', () => {
    const result = resolveSettingsSearch('aspect ratio')
    expect(result.section).toBe('outputs')
    expect(result.matchingIds?.has('output-aspect-ratio')).toBe(true)
    expect(SETTINGS_SEARCH_INDEX.some((entry) => entry.id === 'stage-messages')).toBe(false)
  })

  it('matches scripture viewer column keywords', () => {
    const result = resolveSettingsSearch('two column')
    expect(result.section).toBe('scripture')
    expect(result.matchingIds?.has('scripture-viewer-columns')).toBe(true)
  })

  it('matches live audio capture keywords', () => {
    const result = resolveSettingsSearch('microphone')
    expect(result.section).toBe('audio')
    expect(result.matchingIds?.has('live-audio-capture')).toBe(true)
    expect(result.matchingIds?.has('live-audio-device')).toBe(true)
  })

  it('matches transcript retention keywords and omits removed Audio rows (UI-24)', () => {
    const result = resolveSettingsSearch('transcript retention')
    expect(result.section).toBe('storage')
    expect(result.matchingIds?.has('transcript-retention-mode')).toBe(true)
    expect(SETTINGS_SEARCH_INDEX.some((entry) => entry.id === 'live-transcript-visible')).toBe(
      false
    )
    expect(SETTINGS_SEARCH_INDEX.some((entry) => entry.id === 'live-automation-level')).toBe(false)
  })

  it('matches scripture search quality keywords', () => {
    const result = resolveSettingsSearch('multilingual')
    expect(result.section).toBe('ai')
    expect(result.matchingIds?.has('live-retrieval-quality')).toBe(true)
  })

  it('matches interpreter input channel keywords', () => {
    const result = resolveSettingsSearch('interpreter')
    expect(result.section).toBe('audio')
    expect(result.matchingIds?.has('live-audio-channel-mode')).toBe(true)
  })

  it('matches scripture browse mode keywords', () => {
    const result = resolveSettingsSearch('whole book')
    expect(result.section).toBe('scripture')
    expect(result.matchingIds?.has('scripture-browse-mode')).toBe(true)
  })

  it('matches VAD sensitivity keywords', () => {
    const result = resolveSettingsSearch('vad sensitivity')
    expect(result.section).toBe('audio')
    expect(result.matchingIds?.has('live-audio-vad-sensitivity')).toBe(true)
  })

  it('matches entitlement / plan keywords to account', () => {
    const result = resolveSettingsSearch('entitlement')
    expect(result.section).toBe('account')
    expect(result.matchingIds?.has('account-plan')).toBe(true)
  })

  it('matches advanced mode / production keywords to workspace', () => {
    const result = resolveSettingsSearch('advanced mode')
    expect(result.section).toBe('workspace')
    expect(result.matchingIds?.has('advanced-mode')).toBe(true)
  })

  it('matches direct live / presentation mode keywords to presentation', () => {
    const result = resolveSettingsSearch('direct live')
    expect(result.section).toBe('presentation')
    expect(result.matchingIds?.has('presentation-mode')).toBe(true)
  })

  it('excludes hidden V1 controls (language, performance) from search index (UI-20)', () => {
    const ids = new Set(SETTINGS_SEARCH_INDEX.map((e) => e.id))
    expect(ids.has('language')).toBe(false)
    expect(ids.has('performance')).toBe(false)
    expect(ids.has('prompt-before-auto-start')).toBe(true)
  })

  it.each([
    ['ivory', 'appearance', 'operator-theme'],
    ['sidebar', 'appearance', 'operator-theme'],
    ['lyric following', 'ai', 'lyric-tracking-diagnostics'],
    ['speech to text', 'ai', 'live-transcription-backend'],
    ['template service', 'branding', 'custom-templates'],
    ['timecode', 'localControl', 'time-code-ltc-enabled'],
    ['reset panels', 'workspace', 'workspace-layout'],
    ['import song', 'songs', 'song-library'],
    ['recording retention', 'storage', 'service-recording-retention-days']
  ])('finds %s by task or alias', (query, section, row) => {
    const result = resolveSettingsSearch(query)
    expect(result.section).toBe(section)
    expect(result.matchingIds?.has(row)).toBe(true)
  })

  it('omits development account fixtures', () => {
    expect(resolveSettingsSearch('fixture').matchingIds?.size).toBe(0)
  })

  it('indexes every catalog entry with an id and section', () => {
    for (const entry of SETTINGS_SEARCH_INDEX) {
      expect(entry.id).toBeTruthy()
      expect(entry.section).toBeTruthy()
      expect(entry.label).toBeTruthy()
    }
  })
})

describe('isSettingsRowVisible', () => {
  it('shows all rows when filter is null', () => {
    expect(isSettingsRowVisible('startup', null)).toBe(true)
  })

  it('filters to matching ids', () => {
    const ids = new Set(['startup', 'language'])
    expect(isSettingsRowVisible('startup', ids)).toBe(true)
    expect(isSettingsRowVisible('auto-update', ids)).toBe(false)
  })
})
