export const SETTINGS_SECTIONS = [
  {
    group: 'Preferences',
    id: 'general',
    label: 'General',
    description: 'Choose how VersAI starts, opens plans and checks for updates.'
  },
  {
    group: 'Preferences',
    id: 'appearance',
    label: 'Appearance',
    description: 'Customize the operator interface.'
  },
  {
    group: 'Preferences',
    id: 'workspace',
    label: 'Workspace',
    description: 'Manage panel layout and advanced tools.'
  },
  {
    group: 'Preferences',
    id: 'shortcuts',
    label: 'Keyboard shortcuts',
    description: 'Choose keys for common actions.'
  },
  {
    group: 'Content',
    id: 'songs',
    label: 'Songs',
    description: 'Import songs, export your library and manage quick access.'
  },
  {
    group: 'Content',
    id: 'scripture',
    label: 'Scripture',
    description: 'Install Bible translations and choose how to browse and compare passages.'
  },
  {
    group: 'Content',
    id: 'media',
    label: 'Media',
    description: 'Choose which libraries expand pinned, recent and frequently used items.'
  },
  {
    group: 'Content',
    id: 'branding',
    label: 'Branding & templates',
    description: 'Set the church logo and manage templates for displays and service plans.'
  },
  {
    group: 'Production',
    id: 'presentation',
    label: 'Presentation',
    description: 'Choose how slides go live and how services start.'
  },
  {
    group: 'Production',
    id: 'outputs',
    label: 'Outputs & displays',
    description: 'Route audience, stage and stream outputs to displays and network devices.'
  },
  {
    group: 'Production',
    id: 'audio',
    label: 'Audio & recording',
    description: 'Choose a microphone, check levels and set recording defaults.'
  },
  {
    group: 'Production',
    id: 'ai',
    label: 'AI & intelligence',
    description: 'Configure transcription, scripture suggestions and local AI models.'
  },
  {
    group: 'Production',
    id: 'localControl',
    label: 'Automation & integrations',
    description: 'Connect controllers, lighting and timecode sources.'
  },
  {
    group: 'System',
    id: 'account',
    label: 'Account',
    description: 'Review your plan, included features and usage.'
  },
  {
    group: 'System',
    id: 'storage',
    label: 'Storage & privacy',
    description: 'Choose how long to keep transcripts and service recordings on this computer.'
  },
  {
    group: 'System',
    id: 'backup',
    label: 'Backup & restore',
    description: 'Export or restore your local database and settings.'
  },
  {
    group: 'System',
    id: 'diagnostics',
    label: 'Diagnostics',
    description: 'Check displays, media folders, logs and other system resources.'
  },
  {
    group: 'System',
    id: 'about',
    label: 'About',
    description: 'View application and runtime versions.'
  }
] as const

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]['id']

export interface SettingsSearchEntry {
  id: string
  section: SettingsSectionId
  label: string
  /** Extra keywords / aliases (e.g. OBS, chroma). */
  keywords?: string[]
}

/** Catalog of searchable settings rows and section aliases. */
export const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = [
  {
    id: 'workspace-layout',
    section: 'workspace',
    label: 'Reset workspace layout',
    keywords: ['panels', 'dock', 'tabs', 'restore workspace', 'default layout']
  },
  {
    id: 'quick-songs',
    section: 'songs',
    label: 'Expand song quick access',
    keywords: ['pinned', 'recent songs', 'frequent', 'favorites']
  },
  {
    id: 'library-review',
    section: 'media',
    label: 'Library check and migration',
    keywords: [
      'duplicates',
      'repair',
      'missing',
      'relink',
      'storage',
      'migration',
      'import',
      'cleanup'
    ]
  },
  {
    id: 'quick-media',
    section: 'media',
    label: 'Expand media quick access',
    keywords: ['pinned', 'recent media', 'frequent', 'favorites', 'videos', 'images']
  },
  {
    id: 'quick-slides',
    section: 'media',
    label: 'Expand slide quick access',
    keywords: ['pinned', 'recent slides', 'frequent', 'favorites', 'decks']
  },
  {
    id: 'operator-language',
    section: 'general',
    label: 'Live control language',
    keywords: ['language', 'operator', 'français', 'español', 'localisation']
  },
  {
    id: 'startup',
    section: 'general',
    label: 'Preferred Startup Behavior',
    keywords: ['startup', 'dashboard', 'last project', 'new project', 'last plan', 'new plan']
  },
  {
    id: 'presentation-mode',
    section: 'presentation',
    label: 'Presentation Mode',
    keywords: ['direct live', 'preview', 'single screen', 'single click', 'workflow']
  },
  {
    id: 'default-location',
    section: 'general',
    label: 'Default plan folder',
    keywords: ['folder', 'directory', 'path', 'default location', 'default project location']
  },
  {
    id: 'auto-update',
    section: 'general',
    label: 'Check for updates at startup',
    keywords: ['update', 'auto update', 'releases']
  },
  {
    id: 'prompt-before-auto-start',
    section: 'presentation',
    label: 'Prompt before auto-starting service',
    keywords: ['service', 'auto start', 'recording', 'consent', 'prompt']
  },
  {
    id: 'advanced-mode',
    section: 'workspace',
    label: 'Advanced / Production Mode',
    keywords: ['advanced', 'advanced mode', 'production mode', 'power user']
  },
  {
    id: 'recent-projects',
    section: 'general',
    label: 'Recent plans',
    keywords: ['recent', 'projects', 'history', 'services', 'recent services']
  },
  {
    id: 'custom-templates',
    section: 'branding',
    label: 'Custom Service Templates',
    keywords: ['templates', 'order of service']
  },
  {
    id: 'local-ai-assistant',
    section: 'ai',
    label: 'AI Models & Downloads',
    keywords: [
      'slm',
      'model downloads',
      'models',
      'granite',
      'spokenly',
      'llama',
      'storage',
      'disk space',
      'remove',
      'delete',
      'song authoring',
      'structured generation',
      'ai'
    ]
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
    id: 'operator-theme',
    section: 'appearance',
    label: 'Operator Theme',
    keywords: [
      'theme',
      'dark',
      'light',
      'system',
      'appearance',
      'ivory',
      'slate',
      'midnight',
      'graphite',
      'studio black',
      'high contrast',
      'accent',
      'colour',
      'color',
      'density',
      'font size',
      'motion',
      'sidebar',
      'labels'
    ]
  },
  {
    id: 'church-logo',
    section: 'branding',
    label: 'Church Logo',
    keywords: ['logo', 'branding', 'church logo', 'logo mode', 'upload logo']
  },
  {
    id: 'outputs-displays',
    section: 'outputs',
    label: 'Display Routing & Outputs',
    keywords: [
      'routing',
      'translation',
      'transliteration',
      'bilingual',
      'song language',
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
    section: 'branding',
    label: 'Display templates',
    keywords: ['template', 'region', 'layout', 'lower third', 'display design', 'compositor']
  },
  {
    id: 'default-presentation-font',
    section: 'presentation',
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
    section: 'songs',
    label: 'Song Library Data',
    keywords: [
      'songs',
      'import',
      'export',
      'library',
      'chordpro',
      'openlyrics',
      'library & import',
      'import song',
      'bulk import',
      'export song library'
    ]
  },
  {
    id: 'bible-translations',
    section: 'scripture',
    label: 'Bible Translations',
    keywords: [
      'bible',
      'translation',
      'scripture',
      'osis',
      'usfm',
      'zefania',
      'opensong',
      'usx',
      'install translation',
      'install bible',
      'import bible',
      'bible versions'
    ]
  },
  {
    id: 'scripture-version-display',
    section: 'scripture',
    label: 'Translation label format',
    keywords: ['version', 'translation', 'abbreviation', 'kjv', 'bible display', 'label']
  },
  {
    id: 'scripture-viewer-columns',
    section: 'scripture',
    label: 'Scripture Viewer Columns',
    keywords: ['scripture', 'columns', 'viewer', 'layout', 'two column']
  },
  {
    id: 'scripture-browse-mode',
    section: 'scripture',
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
    id: 'transcript-display-polish',
    section: 'ai',
    label: 'Transcript cleanup',
    keywords: ['clean up', 'spokenly', 'polish', 'punctuation', 'language model', 'corrections']
  },
  {
    id: 'live-custom-hotwords',
    section: 'ai',
    label: 'Custom hotwords & vocabulary',
    keywords: [
      'hotwords',
      'vocabulary',
      'custom words',
      'church name',
      'pastor',
      'names',
      'pronunciation',
      'alias',
      'spelling',
      'correction'
    ]
  },
  {
    id: 'live-transcription-backend',
    section: 'ai',
    label: 'Transcription mode and spoken language',
    keywords: [
      'basic',
      'standard',
      'high',
      'ultra',
      'asr',
      'speech recognition',
      'whisper',
      'voice language',
      'speech to text',
      'models',
      'transcription',
      'quality',
      'basic',
      'standard',
      'high',
      'ultra',
      'language',
      'spoken language',
      'multilingual'
    ]
  },
  {
    id: 'inference-device-preference',
    section: 'ai',
    label: 'Inference acceleration',
    keywords: [
      'gpu',
      'cpu',
      'directml',
      'cuda',
      'coreml',
      'hardware acceleration',
      'inference',
      'device preference'
    ]
  },
  {
    id: 'live-retrieval-quality',
    section: 'ai',
    label: 'Scripture search quality',
    keywords: [
      'retrieval',
      'embeddings',
      'semantic search',
      'bible search',
      'search',
      'balanced',
      'accurate',
      'multilingual',
      'offline',
      'quality'
    ]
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
    keywords: [
      'pair',
      'token',
      'read-only',
      'scopes',
      'mobile remote',
      'browser stage',
      'QR code',
      'presenter'
    ]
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
    id: 'scripture-snooze',
    section: 'ai',
    label: 'Auto-Live pause duration',
    keywords: ['snooze', 'scripture', 'suppress']
  },
  {
    id: 'live-suggestion-auto-agenda',
    section: 'ai',
    label: 'Auto-add accepted suggestions to Agenda',
    keywords: ['agenda', 'auto add', 'live suggestions', 'scripture', 'service plan']
  },
  {
    id: 'scripture-automation',
    section: 'ai',
    label: 'Scripture automation',
    keywords: [
      'auto-live',
      'auto live',
      'auto-stage',
      'auto stage',
      'suggestions only',
      'preview',
      'projection'
    ]
  },
  {
    id: 'live-lyric-tracking',
    section: 'ai',
    label: 'Live lyric tracking',
    keywords: [
      'lyric following',
      'song',
      'follow lyrics',
      'singing',
      'worship',
      'slide suggestions'
    ]
  },
  {
    id: 'scripture-follow-along-mode',
    section: 'ai',
    label: 'Scripture verse follow-along',
    keywords: [
      'follow along',
      'auto advance',
      'pre-stage',
      'verse completion',
      'next verse',
      'scripture',
      'reading',
      'live'
    ]
  },
  {
    id: 'voice-navigation-cues',
    section: 'ai',
    label: 'Voice navigation cues',
    keywords: [
      'voice cue',
      'voice command',
      'hands free',
      'next verse',
      'previous verse',
      'go back',
      'jump to verse',
      'chapter',
      'navigation',
      'scripture'
    ]
  },
  {
    id: 'live-suggestion-diagnostics',
    section: 'ai',
    label: 'Diagnostics Mode',
    keywords: [
      'diagnostics',
      'suggestions',
      'tracker',
      'retrieval',
      'embeddings',
      'semantic search',
      'bible search',
      'export json'
    ]
  },
  {
    id: 'lyric-tracking-diagnostics',
    section: 'ai',
    label: 'Lyric tracking diagnostics',
    keywords: [
      'diagnostics',
      'lyric',
      'tracking',
      'lyrics',
      'lyric following',
      'song tracking',
      'evidence',
      'calibration',
      'export'
    ]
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
    id: 'speaker-detection',
    section: 'audio',
    label: 'Speaker detection',
    keywords: ['speakers', 'diarization', 'diarisation', 'recordings', 'model pack', 'download']
  },
  {
    id: 'service-recording-default',
    section: 'audio',
    label: 'Record services by default',
    keywords: ['recording', 'record', 'archive', 'consent', 'policy', 'default']
  },
  {
    id: 'service-recording-retention-days',
    section: 'storage',
    label: 'Recording retention days',
    keywords: ['recording', 'recording retention', 'retention', 'days', 'delete', 'expire']
  },
  {
    id: 'service-recording-max-gb',
    section: 'storage',
    label: 'Recording storage cap',
    keywords: ['recording', 'storage', 'gb', 'disk', 'quota', 'cap']
  },
  {
    id: 'transcript-retention-mode',
    section: 'audio',
    label: 'Transcript retention',
    keywords: ['transcript', 'retention', 'privacy', 'session', 'save local']
  },
  {
    id: 'transcript-retention-days',
    section: 'audio',
    label: 'Saved transcript retention days',
    keywords: ['transcript', 'retention', 'days', 'delete', 'expire', 'save local']
  },
  {
    id: 'service-recording-wipe',
    section: 'storage',
    label: 'Delete all recordings',
    keywords: ['recording', 'wipe', 'delete', 'clear', 'archive']
  },
  {
    id: 'time-code-ltc-enabled',
    section: 'localControl',
    label: 'Ingest SMPTE LTC',
    keywords: ['ltc', 'smpte', 'time code', 'timecode', 'audio', 'sync']
  },
  {
    id: 'time-code-ltc-device',
    section: 'localControl',
    label: 'LTC device filter',
    keywords: ['ltc', 'device', 'input', 'audio', 'filter']
  },
  {
    id: 'time-code-ltc-channel',
    section: 'localControl',
    label: 'LTC channel index',
    keywords: ['ltc', 'channel', 'index', 'primary']
  },
  {
    id: 'time-code-ltc-frame-rate',
    section: 'localControl',
    label: 'LTC expected rate',
    keywords: ['ltc', 'frame rate', '30', '29.97', 'drop-frame', 'df']
  },
  {
    id: 'time-code-mtc-enabled',
    section: 'localControl',
    label: 'Ingest MIDI Time Code',
    keywords: ['mtc', 'midi', 'time code', 'timecode', 'sync', 'quarter frame']
  },
  {
    id: 'time-code-mtc-port',
    section: 'localControl',
    label: 'MTC MIDI port id',
    keywords: ['mtc', 'midi', 'port', 'web midi']
  },
  {
    id: 'time-code-mtc-frame-rate',
    section: 'localControl',
    label: 'MTC expected rate',
    keywords: ['mtc', 'frame rate', 'sysex', 'quarter frame']
  },
  {
    id: 'time-code-user-offset',
    section: 'localControl',
    label: 'Operator time-code offset',
    keywords: ['offset', 'bias', 'µs', 'microseconds', 'lag']
  },
  {
    id: 'time-code-freewheel-ms',
    section: 'localControl',
    label: 'Freewheel duration',
    keywords: ['freewheel', 'lost', 'timeout', 'ms']
  },
  {
    id: 'time-code-diagnostics',
    section: 'localControl',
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

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[-&/\s]+/g, ' ')
    .trim()
}

function entryMatches(entry: SettingsSearchEntry, query: string): boolean {
  const section = SETTINGS_SECTIONS.find((s) => s.id === entry.section)
  const fields = [entry.label, section?.label ?? '', ...(entry.keywords ?? [])].map(normalize)
  if (query === 'ai') return entry.section === 'ai'
  return query.split(' ').every((token) => fields.some((value) => value.includes(token)))
}

/**
 * Resolve a settings search query into a target section and filtered row ids.
 * Empty / whitespace query clears filtering (matchingIds null, section null).
 */
export function resolveSettingsSearch(
  query: string,
  index: SettingsSearchEntry[] = SETTINGS_SEARCH_INDEX
): SettingsSearchResult {
  const trimmed = normalize(query)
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

  const phraseMatch = matches.find(
    (m) => normalize(m.label).includes(trimmed) || m.keywords?.some((k) => normalize(k) === trimmed)
  )

  return {
    section:
      SETTINGS_SECTIONS.find((s) => counts.has(s.id) && normalize(s.label) === trimmed)?.id ??
      phraseMatch?.section ??
      bestSection,
    matchingIds: new Set(matches.map((m) => m.id))
  }
}

/** Whether a settings row should render given the current search filter. */
export function isSettingsRowVisible(rowId: string, matchingIds: Set<string> | null): boolean {
  if (matchingIds === null) return true
  return matchingIds.has(rowId)
}
