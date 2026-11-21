export const AGENDA_MEDIA_EXTENSIONS = [
  'mp4',
  'webm',
  'mov',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'mp3',
  'wav',
  'ogg',
  'm4a'
] as const

export const AGENDA_DOCUMENT_EXTENSIONS = [
  'pptx',
  'ppsx',
  'ppt',
  'pdf',
  'odp',
  'txt',
  'json',
  'chordpro',
  'cho',
  'pro'
] as const

export const AGENDA_MEDIA_FILTERS = [
  { name: 'Media Files', extensions: [...AGENDA_MEDIA_EXTENSIONS] }
]

export const AGENDA_DOCUMENT_FILTERS = [
  { name: 'Presentations & documents', extensions: [...AGENDA_DOCUMENT_EXTENSIONS] }
]

const MEDIA_EXTENSION_SET = new Set<string>(AGENDA_MEDIA_EXTENSIONS)
const DOCUMENT_EXTENSION_SET = new Set<string>(AGENDA_DOCUMENT_EXTENSIONS)

export type AgendaFileKind = 'media' | 'document' | 'unsupported'

/** Classify a file path by extension for Agenda ingestion. */
export function classifyAgendaFile(filePath: string): AgendaFileKind {
  const normalized = filePath.replace(/\\/g, '/')
  const baseName = normalized.split('/').pop() ?? ''
  const dotIndex = baseName.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === baseName.length - 1) return 'unsupported'
  const ext = baseName.slice(dotIndex + 1).toLowerCase()
  if (MEDIA_EXTENSION_SET.has(ext)) return 'media'
  if (DOCUMENT_EXTENSION_SET.has(ext)) return 'document'
  return 'unsupported'
}

/**
 * Returns true only when `dataTransfer` represents an external OS file drag
 * (never triggers for internal `dnd-kit` pointer drags or text-only drags).
 */
export function isExternalFileDrag(dataTransfer: DataTransfer | null | undefined): boolean {
  if (!dataTransfer) return false
  const types = dataTransfer.types ? Array.from(dataTransfer.types) : []
  if (types.includes('Files')) return true
  return Boolean(dataTransfer.files && dataTransfer.files.length > 0)
}

/**
 * Resolve native file system paths from a `Drop` event's `DataTransfer` via
 * Electron preload `webUtils.getPathForFile`.
 */
export function extractDroppedFilePaths(dataTransfer: DataTransfer | null | undefined): {
  hasFiles: boolean
  filePaths: string[]
  unresolvedCount: number
} {
  if (!dataTransfer || !dataTransfer.files || dataTransfer.files.length === 0) {
    return { hasFiles: false, filePaths: [], unresolvedCount: 0 }
  }
  const files = Array.from(dataTransfer.files)
  const filePaths: string[] = []
  let unresolvedCount = 0
  const getPathForFile = typeof window !== 'undefined' ? window.api?.fs?.getPathForFile : undefined

  for (const file of files) {
    let resolved = ''
    try {
      if (typeof getPathForFile === 'function') {
        resolved = getPathForFile(file) || ''
      } else {
        const legacyPath = (file as File & { path?: string }).path
        if (typeof legacyPath === 'string') resolved = legacyPath
      }
    } catch {
      resolved = ''
    }
    if (resolved) {
      filePaths.push(resolved)
    } else {
      unresolvedCount += 1
    }
  }

  return { hasFiles: true, filePaths, unresolvedCount }
}
