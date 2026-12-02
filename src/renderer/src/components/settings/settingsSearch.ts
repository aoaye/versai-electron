export type SettingsSectionId =
  | 'general'
  | 'account'
  | 'appearance'
  | 'outputs'
  | 'media'
  | 'audio'
  | 'localControl'
  | 'shortcuts'
  | 'backup'
  | 'diagnostics'
  | 'about'

export interface SettingsSearchEntry {
  id: string
  section: SettingsSectionId
  label: string
  /** Extra keywords / aliases (e.g. OBS, chroma). */
  keywords?: string[]
}

export const SETTINGS_SECTIONS: { id: SettingsSectionId; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'account', label: 'Account' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'outputs', label: 'Outputs & Displays' },
  { id: 'media', label: 'Media / Library / Import' },
  { id: 'audio', label: 'Live Audio' },
  { id: 'localControl', label: 'Local Control' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'backup', label: 'Backup' },
  { id: 'diagnostics', label: 'Diagnostics' },
  { id: 'about', label: 'About' }
]

/** Catalog of searchable settings rows and section aliases. */
export const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = [
  {
    id: 'startup',
    section: 'general',
    label: 'Preferred Startup Behavior',
    keywords: ['startup', 'dashboard', 'last project', 'new project']
  },
  {
    id: 'presentation-mode',
    section: 'general',
    label: 'Presentation Mode',
    keywords: ['direct live', 'preview', 'single screen', 'single click', 'workflow']
  },
  {
    id: 'default-location',
    section: 'general',
    label: 'Default Project Location',
    keywords: ['folder', 'directory', 'path', 'default location']
  },
  {
    id: 'auto-update',
    section: 'general',
    label: 'Auto Updates',
    keywords: ['update', 'auto update', 'releases']
  },
  {
    id: 'prompt-before-auto-start',
    section: 'general',
    label: 'Prompt before auto-starting service',
    keywords: ['service', 'auto start', 'recording', 'consent', 'prompt']
  },
  {
    id: 'advanced-mode',
    section: 'general',
    label: 'Advanced / Production Mode',
    keywords: ['advanced', 'advanced mode', 'production', 'topology', 'diagnostics', 'power user']
  },
  {
    id: 'system-performance-mode',
    section: 'general',
    label: 'System Performance Mode',
    keywords: [
      'system performance',
      'performance mode',
      'quality',
      'low power',
      'balanced',
      'slm polish'
    ]
  },
  {
    id: 'recent-projects',
    section: 'general',
    label: 'Recent Services',
    keywords: ['recent', 'projects', 'history', 'services']
  },
  {
    id: 'custom-templates',
    section: 'general',
    label: 'Custom Service Templates',
    keywords: ['templates', 'order of service']
  },
  {
    id: 'local-ai-assistant',
    section: 'general',
    label: 'Local AI Assistant',
    keywords: ['slm', 'qwen', 'llama', 'song authoring', 'structured generation', 'ai']
  },
  {
    id: 'account-plan',
    section: 'account',
    label: 'Plan & entitlement status',
    keywords: [
      'account',
      'plan',
      'entitlement',
      'trial',
      'billing',
      'offline',
      'grace',
      'subscription',
      'organization'
    ]
  },
  {
    id: 'account-capabilities',
    section: 'account',
    label: 'Plan feature limits',
    keywords: ['capability', 'locked', 'denied', 'reason', 'not entitled']
  },
  {
    id: 'account-allowance',
    section: 'account',
    label: 'Usage & allowance',
    keywords: ['usage', 'quota', 'meter', 'allowance', 'ai', 'storage']
  },
  {
    id: 'account-fixture',
    section: 'account',
    label: 'Entitlement fixture scenarios',
    keywords: ['fixture', 'scenario', 'qa', 'dev']
  },
  {
    id: 'operator-theme',
    section: 'appearance',
    label: 'Operator Theme',
    keywords: ['theme', 'dark', 'light', 'system', 'appearance']
  },
  {
    id: 'church-logo',
    section: 'appearance',
    label: 'Church Logo',
    keywords: ['logo', 'branding', 'church logo', 'logo mode', 'upload logo']
  },
  {
    id: 'outputs-displays',
    section: 'outputs',
    label: 'Display Routing & Outputs',
    keywords: [
      'routing',
      'monitor',
      'screen',
      'audience',
      'stage',
      'stream',
      'display',
      'OBS',
      'chroma',
      'green screen',
      'transparent',
      'capture',
      'stream overlay',
      'output'
    ]
  },
  {
    id: 'output-aspect-ratio',
    section: 'outputs',
    label: 'Output Aspect Ratio',
    keywords: [
      'aspect ratio',
      '16:9',
      '16:10',
      '4:3',
      'custom',
      'led wall',
      'screen ratio',
      'canvas',
      'preview'
    ]
  },
  {
    id: 'display-templates',
    section: 'outputs',
    label: 'Display templates',
    keywords: ['template', 'region', 'layout', 'lower third', 'display design', 'compositor']
  },
  {
    id: 'default-presentation-font',
    section: 'outputs',
    label: 'Default Presentation Font',
    keywords: ['font', 'typography', 'presentation font', 'default font', 'outfit', 'playfair']
  },
  {
    id: 'stage-routes',
    section: 'outputs',
    label: 'Stage routes',
    keywords: ['stage', 'route', 'multi', 'display', 'binding', 'disconnect', 'aux']
  },
  {
    id: 'stage-profiles',
    section: 'outputs',
    label: 'Stage profiles',
    keywords: [
      'stage',
      'confidence',
      'widget',
      'next slide',
      'countdown',
      'worship leader',
      'stage profile'
    ]
  },
  {
    id: 'ndi-output',
    section: 'outputs',
    label: 'NDI network output',
    keywords: ['NDI', 'network', 'broadcast', 'stream', 'High Bandwidth', 'integration.ndi']
  },
  {
    id: 'song-library',
    section: 'media',
    label: 'Song Library Data',
    keywords: ['songs', 'import', 'export', 'library', 'chordpro', 'openlyrics']
  },
  {
    id: 'bible-translations',
    section: 'media',
    label: 'Bible Translations',
    keywords: ['bible', 'translation', 'scripture', 'osis', 'usfm', 'zefania']
  },
  {
    id: 'scripture-version-display',
    section: 'media',
    label: 'Translation label format',
    keywords: ['version', 'translation', 'abbreviation', 'kjv', 'bible display', 'label']
  },
  {
    id: 'scripture-viewer-columns',
    section: 'media',
    label: 'Scripture Viewer Columns',
    keywords: ['scripture', 'columns', 'viewer', 'layout', 'two column']
  },
  {
    id: 'scripture-browse-mode',
    section: 'media',
    label: 'Scripture Browse Mode',
    keywords: ['scripture', 'continuous', 'whole book', 'scroll', 'chapter', 'browse']
  },
  {
    id: 'live-audio-capture',
    section: 'audio',
    label: 'Enable audio capture',
    keywords: ['microphone', 'mic', 'capture', 'live audio', 'transcription']
  },
  {
    id: 'live-transcript-visible',
    section: 'audio',
    label: 'Show live transcript',
    keywords: ['transcript', 'asr', 'hide', 'panel', 'provisional']
  },
  {
    id: 'live-transcription-backend',
    section: 'audio',
    label: 'Live transcription backend',
    keywords: ['moonshine', 'whisper', 'asr', 'model', 'backend', 'quality']
  },
  {
    id: 'live-retrieval-quality',
    section: 'audio',
    label: 'Scripture search quality',
    keywords: ['retrieval', 'search', 'balanced', 'accurate', 'multilingual', 'offline', 'quality']
  },
  {
    id: 'local-control-enable',
    section: 'localControl',
    label: 'Enable local control API',
    keywords: ['companion', 'websocket', 'pairing', 'automation', 'local control']
  },
  {
    id: 'local-control-lan',
    section: 'localControl',
    label: 'LAN exposure',
    keywords: ['lan', 'firewall', 'bind', 'network', 'local control']
  },
  {
    id: 'local-control-pairing',
    section: 'localControl',
    label: 'Pairing codes',
    keywords: ['pair', 'token', 'read-only', 'scopes']
  },
  {
    id: 'local-control-clients',
    section: 'localControl',
    label: 'Paired clients',
    keywords: ['revoke', 'inventory', 'clients', 'audit']
  },
  {
    id: 'midi-control-enable',
    section: 'localControl',
    label: 'MIDI control',
    keywords: ['midi', 'controller', 'cc', 'note', 'transport', 'learn']
  },
  {
    id: 'midi-control-profile',
    section: 'localControl',
    label: 'MIDI profile armed',
    keywords: ['midi', 'profile', 'capability', 'mapping']
  },
  {
    id: 'midi-control-devices',
    section: 'localControl',
    label: 'MIDI devices',
    keywords: ['midi', 'unbound', 'reconnect', 'device']
  },
  {
    id: 'midi-control-learn',
    section: 'localControl',
    label: 'MIDI learn',
    keywords: ['midi', 'learn', 'confirm', 'bind']
  },
  {
    id: 'midi-control-mappings',
    section: 'localControl',
    label: 'MIDI mappings',
    keywords: ['midi', 'mapping', 'command']
  },
  {
    id: 'lighting-control-enable',
    section: 'localControl',
    label: 'Lighting control',
    keywords: ['lighting', 'dmx', 'art-net', 'artnet', 'sacn', 'look']
  },
  {
    id: 'lighting-control-arm',
    section: 'localControl',
    label: 'Lighting arm & fail-safe',
    keywords: ['lighting', 'arm', 'disarm', 'fail-safe', 'hold', 'release']
  },
  {
    id: 'lighting-control-fail-safe',
    section: 'localControl',
    label: 'Lighting fail-safe',
    keywords: ['lighting', 'fail-safe', 'hold', 'release', 'blackout']
  },
  {
    id: 'lighting-control-endpoints',
    section: 'localControl',
    label: 'Lighting endpoints',
    keywords: ['lighting', 'universe', 'endpoint', 'look']
  },
  {
    id: 'lighting-control-test',
    section: 'localControl',
    label: 'Lighting test',
    keywords: ['lighting', 'test', 'guarded']
  },
  {
    id: 'timecode-cues-enable',
    section: 'localControl',
    label: 'Time-coded cues',
    keywords: ['timecode', 'cue', 'sequence', 'arm', 'chase', 'service clock']
  },
  {
    id: 'timecode-cues-arm',
    section: 'localControl',
    label: 'Cue arm & disarm',
    keywords: ['timecode', 'cue', 'arm', 'disarm', 'sequence']
  },
  {
    id: 'timecode-cues-sequences',
    section: 'localControl',
    label: 'Cue sequences',
    keywords: ['timecode', 'cue', 'sequence', 'demo']
  },
  {
    id: 'automation-workspace-inspect',
    section: 'localControl',
    label: 'Automation workspace',
    keywords: ['automation', 'workspace', 'conflicts', 'dry-run', 'preflight', 'import', 'export']
  },
  {
    id: 'automation-workspace-dry-run',
    section: 'localControl',
    label: 'Automation dry-run',
    keywords: ['automation', 'dry-run', 'simulate', 'cue', 'lighting']
  },
  {
    id: 'automation-workspace-import',
    section: 'localControl',
    label: 'Automation import/export',
    keywords: ['automation', 'import', 'export', 'bundle', 'review']
  },
  {
    id: 'live-automation-level',
    section: 'audio',
    label: 'Automation level',
    keywords: ['automation', 'suggestions', 'auto display', 'fully automatic', 'live scripture']
  },
  {
    id: 'live-suggestion-auto-agenda',
    section: 'audio',
    label: 'Auto-add accepted suggestions to Agenda',
    keywords: ['agenda', 'auto add', 'live suggestions', 'scripture', 'service plan']
  },
  {
    id: 'live-suggestion-diagnostics',
    section: 'audio',
    label: 'Live suggestion diagnostics',
    keywords: ['diagnostics', 'suggestions', 'tracker', 'retrieval', 'export json']
  },
  {
    id: 'lyric-tracking-diagnostics',
    section: 'audio',
    label: 'Lyric tracking diagnostics',
    keywords: ['diagnostics', 'lyric', 'tracking', 'evidence', 'calibration', 'export']
  },
  {
    id: 'live-audio-device',
    section: 'audio',
    label: 'Input device',
    keywords: ['device', 'microphone', 'mixer', 'usb', 'input']
  },
  {
    id: 'live-audio-channel-mode',
    section: 'audio',
    label: 'Input channel',
    keywords: ['channel', 'mono', 'left', 'right', 'stereo', 'interpreter', 'bilingual']
  },
  {
    id: 'live-audio-meter',
    section: 'audio',
    label: 'Input level',
    keywords: ['level', 'meter', 'rms', 'volume', 'speech']
  },
  {
    id: 'live-audio-topology',
    section: 'audio',
    label: 'Input channel topology',
    keywords: ['channels', 'topology', 'multichannel', 'click', 'stem', 'ltc', 'inspect']
  },
  {
    id: 'audio-routing-matrix',
    section: 'audio',
    label: 'Multichannel output routing',
    keywords: [
      'routing',
      'matrix',
      'output',
      'click',
      'cue',
      'multichannel',
      'audio.routing.multichannel'
    ]
  },
  {
    id: 'live-audio-processing',
    section: 'audio',
    label: 'Microphone processing',
    keywords: ['echo cancellation', 'noise suppression', 'gain', 'mixer feed', 'processing']
  },
  {
    id: 'live-audio-vad',
    section: 'audio',
    label: 'Voice activity detection',
    keywords: ['vad', 'speech', 'silence', 'activity', 'voice']
  },
  {
    id: 'live-audio-vad-sensitivity',
    section: 'audio',
    label: 'VAD sensitivity',
    keywords: ['vad', 'sensitivity', 'threshold', 'noise', 'conservative']
  },
  {
    id: 'service-recording-default',
    section: 'audio',
    label: 'Record services by default',
    keywords: ['recording', 'record', 'archive', 'consent', 'policy', 'default']
  },
  {
    id: 'service-recording-retention-days',
    section: 'audio',
    label: 'Recording retention days',
    keywords: ['recording', 'retention', 'days', 'delete', 'expire']
  },
  {
    id: 'service-recording-max-gb',
    section: 'audio',
    label: 'Recording storage cap',
    keywords: ['recording', 'storage', 'gb', 'disk', 'quota', 'cap']
  },
  {
    id: 'transcript-retention-mode',
    section: 'audio',
    label: 'Transcript retention',
    keywords: [
      'transcript',
      'retention',
      'privacy',
      'session',
      'save local',
      'asr',
      'service intelligence'
    ]
  },
  {
    id: 'transcript-retention-days',
    section: 'audio',
    label: 'Saved transcript retention days',
    keywords: ['transcript', 'retention', 'days', 'delete', 'expire', 'save local']
  },
  {
    id: 'service-recording-wipe',
    section: 'audio',
    label: 'Delete all recordings',
    keywords: ['recording', 'wipe', 'delete', 'clear', 'archive']
  },
  {
    id: 'time-code-ltc-enabled',
    section: 'audio',
    label: 'Ingest SMPTE LTC',
    keywords: ['ltc', 'smpte', 'time code', 'timecode', 'audio', 'sync']
  },
  {
    id: 'time-code-ltc-device',
    section: 'audio',
    label: 'LTC device filter',
    keywords: ['ltc', 'device', 'input', 'audio', 'filter']
  },
  {
    id: 'time-code-ltc-channel',
    section: 'audio',
    label: 'LTC channel index',
    keywords: ['ltc', 'channel', 'index', 'primary']
  },
  {
    id: 'time-code-ltc-frame-rate',
    section: 'audio',
    label: 'LTC expected rate',
    keywords: ['ltc', 'frame rate', '30', '29.97', 'drop-frame', 'df']
  },
  {
    id: 'time-code-mtc-enabled',
    section: 'audio',
    label: 'Ingest MIDI Time Code',
    keywords: ['mtc', 'midi', 'time code', 'timecode', 'sync', 'quarter frame']
  },
  {
    id: 'time-code-mtc-port',
    section: 'audio',
    label: 'MTC MIDI port id',
    keywords: ['mtc', 'midi', 'port', 'web midi']
  },
  {
    id: 'time-code-mtc-frame-rate',
    section: 'audio',
    label: 'MTC expected rate',
    keywords: ['mtc', 'frame rate', 'sysex', 'quarter frame']
  },
  {
    id: 'time-code-user-offset',
    section: 'audio',
    label: 'Operator time-code offset',
    keywords: ['offset', 'bias', 'µs', 'microseconds', 'lag']
  },
  {
    id: 'time-code-freewheel-ms',
    section: 'audio',
    label: 'Freewheel duration',
    keywords: ['freewheel', 'lost', 'timeout', 'ms']
  },
  {
    id: 'time-code-diagnostics',
    section: 'audio',
    label: 'Time code diagnostics',
    keywords: ['diagnostics', 'time code', 'timecode', 'lock', 'drift', 'freewheel']
  },
  {
    id: 'keyboard-shortcuts',
    section: 'shortcuts',
    label: 'Custom Keyboard Shortcuts',
    keywords: [
      'hotkey',
      'binding',
      'keyboard',
      'shortcut',
      'key',
      'jump',
      '1-9',
      'remap',
      'restore defaults'
    ]
  },
  {
    id: 'backup-restore',
    section: 'backup',
    label: 'Backup & Restore',
    keywords: ['backup', 'restore', 'export backup', 'import backup']
  },
  {
    id: 'system-diagnostics',
    section: 'diagnostics',
    label: 'System status & diagnostics',
    keywords: ['diagnostics', 'status', 'ffmpeg', 'logs', 'support']
  },
  {
    id: 'about-app',
    section: 'about',
    label: 'About VersAI',
    keywords: ['version', 'build', 'electron', 'about']
  }
]

export interface SettingsSearchResult {
  /** Section to switch to when the query matches; null when query is empty. */
  section: SettingsSectionId | null
  /** Row ids to show; null means show all rows (empty query). Empty set = no matches. */
  matchingIds: Set<string> | null
}

function entryMatches(entry: SettingsSearchEntry, query: string): boolean {
  if (entry.label.toLowerCase().includes(query)) return true
  if (entry.section.toLowerCase().includes(query)) return true
  const sectionLabel = SETTINGS_SECTIONS.find((s) => s.id === entry.section)?.label
  if (sectionLabel?.toLowerCase().includes(query)) return true
  return (entry.keywords ?? []).some((kw) => kw.toLowerCase().includes(query))
}

/**
 * Resolve a settings search query into a target section and filtered row ids.
 * Empty / whitespace query clears filtering (matchingIds null, section null).
 */
export function resolveSettingsSearch(
  query: string,
  index: SettingsSearchEntry[] = SETTINGS_SEARCH_INDEX
): SettingsSearchResult {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) {
    return { section: null, matchingIds: null }
  }

  const matches = index.filter((entry) => entryMatches(entry, trimmed))
  if (matches.length === 0) {
    return { section: null, matchingIds: new Set() }
  }

  const counts = new Map<SettingsSectionId, number>()
  for (const match of matches) {
    counts.set(match.section, (counts.get(match.section) ?? 0) + 1)
  }

  let bestSection = matches[0].section
  let bestCount = 0
  for (const section of SETTINGS_SECTIONS.map((s) => s.id)) {
    const count = counts.get(section) ?? 0
    if (count > bestCount) {
      bestCount = count
      bestSection = section
    }
  }

  return {
    section: bestSection,
    matchingIds: new Set(matches.map((m) => m.id))
  }
}

/** Whether a settings row should render given the current search filter. */
export function isSettingsRowVisible(rowId: string, matchingIds: Set<string> | null): boolean {
  if (matchingIds === null) return true
  return matchingIds.has(rowId)
}
