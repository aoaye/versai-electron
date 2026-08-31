import type { SongSectionType } from '../../types'
import { parseChordSymbol } from '../chordParse'
import { renderChord } from '../chordRender'
import { SECTION_TYPE_LABELS } from '../../lyrics/parseLyricsIntoSections'
import type {
  ExportDegradationItem,
  ExportDegradationReport,
  ExportSongInput,
  ImportCapabilityReport,
  ImportReportItem,
  ImportedSong,
  SongExportAdapter,
  SongExportResult,
  SongImportAdapter,
  SongImportResult
} from './types'
import {
  buildStructureFromInterchange,
  type ParsedInterchangeChord,
  type ParsedInterchangeLine,
  type ParsedInterchangeSection
} from './structureBuild'
import type { SongVersionMeta } from '../types'

const SECTION_START_TO_TYPE: Record<string, SongSectionType> = {
  start_of_verse: 'verse',
  sov: 'verse',
  start_of_chorus: 'chorus',
  soc: 'chorus',
  start_of_bridge: 'bridge',
  sob: 'bridge',
  start_of_tag: 'tag',
  sot: 'tag',
  start_of_part: 'verse'
}

const SECTION_END_DIRECTIVES = new Set([
  'end_of_verse',
  'eov',
  'end_of_chorus',
  'eoc',
  'end_of_bridge',
  'eob',
  'end_of_tag',
  'eot',
  'end_of_part'
])

const OUTRO_DIRECTIVES = new Set(['outro'])

interface EmptyReport {
  retained: ImportReportItem[]
  normalized: ImportReportItem[]
  unsupported: ImportReportItem[]
  discarded: ImportReportItem[]
  items: ImportReportItem[]
}

function newReportBuckets(): EmptyReport {
  return { retained: [], normalized: [], unsupported: [], discarded: [], items: [] }
}

function addReport(buckets: EmptyReport, item: ImportReportItem): void {
  buckets[item.status].push(item)
  buckets.items.push(item)
}

interface WorkingSection {
  type: SongSectionType
  label: string
  lines: ParsedInterchangeLine[]
}

function newSection(type: SongSectionType, label: string): WorkingSection {
  return { type, label, lines: [] }
}

/**
 * Parse a ChordPro line: strip `[chord]` tokens, capture their offsets, and return the resulting
 * displayText plus chord anchors.
 */
function parseChordProLine(rawLine: string): ParsedInterchangeLine {
  const chords: ParsedInterchangeChord[] = []
  let displayText = ''
  let i = 0
  while (i < rawLine.length) {
    const ch = rawLine[i]
    if (ch === '[') {
      const end = rawLine.indexOf(']', i)
      if (end === -1) {
        displayText += rawLine.slice(i)
        i = rawLine.length
        continue
      }
      const token = rawLine.slice(i + 1, end).trim()
      if (token) {
        const parsed = parseChordSymbol(token)
        const offset = displayText.length
        chords.push({
          sourceToken: token,
          parsed,
          anchor: { kind: 'lyric_range', startOffset: offset, endOffset: offset }
        })
      }
      i = end + 1
      continue
    }
    displayText += ch
    i += 1
  }
  return { displayText: displayText.trimEnd(), chords }
}

function pushLineToSection(section: WorkingSection, line: ParsedInterchangeLine): void {
  section.lines.push(line)
}

function flushSection(sections: WorkingSection[], section: WorkingSection | null): void {
  if (!section) return
  const hasContent =
    section.lines.length > 0 &&
    section.lines.some((l) => l.displayText.length > 0 || l.chords.length > 0)
  if (!hasContent) return
  // Trim trailing blank lines.
  while (
    section.lines.length > 1 &&
    section.lines[section.lines.length - 1].displayText === '' &&
    section.lines[section.lines.length - 1].chords.length === 0
  ) {
    section.lines.pop()
  }
  sections.push(section)
}

export const chordProAdapter: SongImportAdapter & SongExportAdapter = {
  format: 'chordpro',
  extensions: ['chordpro', 'pro', 'chopro', 'cho', 'crd'],
  import({ content, fileName }): SongImportResult {
    const buckets = newReportBuckets()
    const lines = content.replace(/\r\n/g, '\n').split('\n')

    const fileNameWithoutExt = fileName.replace(/\.[^/.]+$/, '')
    let title = fileNameWithoutExt
    let artist: string | null = null
    let composer: string | null = null
    const tagNames: string[] = []
    let originalKey: string | null = null
    let tempoBpm: number | null = null
    let timeSignature: string | null = null

    const sections: WorkingSection[] = []
    let currentSection: WorkingSection | null = null
    const typeCounts: Partial<Record<SongSectionType, number>> = {}

    const ensureSection = (type: SongSectionType, labelOverride?: string): WorkingSection => {
      flushSection(sections, currentSection)
      typeCounts[type] = (typeCounts[type] ?? 0) + 1
      const label = labelOverride ?? `${SECTION_TYPE_LABELS[type]} ${typeCounts[type]}`
      currentSection = newSection(type, label)
      return currentSection
    }

    for (let li = 0; li < lines.length; li += 1) {
      const rawLine = lines[li]
      const trimmed = rawLine.trim()
      if (!trimmed) {
        if (currentSection && currentSection.lines.length > 0) {
          pushLineToSection(currentSection, { displayText: '', chords: [] })
        }
        continue
      }

      const directiveMatch = trimmed.match(/^\{([a-zA-Z_]+)(?::\s*(.*))?\}$/)
      if (directiveMatch) {
        const key = directiveMatch[1].toLowerCase()
        const val = directiveMatch[2]?.trim() ?? ''

        if (key === 'title' || key === 't') {
          title = val || title
          if (val) {
            addReport(buckets, { field: 'title directive', status: 'retained', line: li + 1 })
          }
          continue
        }
        if (key === 'subtitle' || key === 'st') {
          if (val) {
            addReport(buckets, {
              field: 'subtitle directive',
              status: 'unsupported',
              reason: 'Subtitle has no canonical model field',
              line: li + 1
            })
          }
          continue
        }
        if (key === 'artist' || key === 'a' || key === 'author') {
          if (val) {
            artist = val
            addReport(buckets, { field: `${key} directive`, status: 'retained', line: li + 1 })
          }
          continue
        }
        if (key === 'composer' || key === 'c') {
          if (val) {
            composer = val
            addReport(buckets, { field: 'composer directive', status: 'retained', line: li + 1 })
          }
          continue
        }
        if (key === 'key' || key === 'k') {
          if (val) {
            originalKey = val
            addReport(buckets, {
              field: 'key directive',
              status: 'retained',
              reason: 'Mapped to SongVersionMeta.originalKey',
              line: li + 1
            })
          }
          continue
        }
        if (key === 'tempo') {
          const asNumber = Number(val)
          if (Number.isFinite(asNumber) && asNumber > 0) {
            tempoBpm = asNumber
            addReport(buckets, { field: 'tempo directive', status: 'retained', line: li + 1 })
          } else if (val) {
            addReport(buckets, {
              field: 'tempo directive',
              status: 'unsupported',
              reason: `Non-numeric tempo: ${val}`,
              line: li + 1
            })
          }
          continue
        }
        if (key === 'time') {
          if (val) {
            timeSignature = val
            addReport(buckets, { field: 'time directive', status: 'retained', line: li + 1 })
          }
          continue
        }
        if (key === 'tags' || key === 'topic') {
          if (val) {
            for (const t of val
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)) {
              tagNames.push(t)
            }
            addReport(buckets, { field: `${key} directive`, status: 'retained', line: li + 1 })
          }
          continue
        }

        if (SECTION_START_TO_TYPE[key]) {
          const type = SECTION_START_TO_TYPE[key]
          ensureSection(type, val || undefined)
          addReport(buckets, {
            field: `section ${key}`,
            status: 'retained',
            reason: `Mapped to ${type} section`,
            line: li + 1
          })
          continue
        }
        if (SECTION_END_DIRECTIVES.has(key)) {
          flushSection(sections, currentSection)
          currentSection = null
          continue
        }
        if (OUTRO_DIRECTIVES.has(key)) {
          ensureSection('outro', val || undefined)
          continue
        }

        // Comment / instrumental / capo / other directives are preserved as unsupported.
        addReport(buckets, {
          field: `${key} directive`,
          status: 'unsupported',
          reason: 'No canonical model equivalent',
          line: li + 1
        })
        continue
      }

      // Content line — chords and lyrics.
      if (!currentSection) {
        currentSection = newSection('verse', `${SECTION_TYPE_LABELS.verse} 1`)
        typeCounts.verse = 1
      }
      const parsed = parseChordProLine(rawLine)
      pushLineToSection(currentSection, parsed)
      if (parsed.chords.length > 0) {
        addReport(buckets, {
          field: 'inline chord(s)',
          status: 'retained',
          reason: `${parsed.chords.length} chord token(s) anchored to lyric offsets`,
          line: li + 1
        })
      }
      for (const c of parsed.chords) {
        if (c.parsed.status !== 'ok') {
          addReport(buckets, {
            field: `chord token ${c.sourceToken}`,
            status: 'unsupported',
            reason: c.parsed.warning ?? 'Unparseable chord token',
            line: li + 1
          })
        }
      }
    }

    flushSection(sections, currentSection)

    const meta: SongVersionMeta = {
      originalKey,
      defaultKey: originalKey,
      tempoBpm,
      timeSignature,
      label: null
    }

    const interchangeSections: ParsedInterchangeSection[] = sections.map((s) => ({
      type: s.type,
      label: s.label,
      lines: s.lines
    }))
    const structure = buildStructureFromInterchange({ sections: interchangeSections, meta })

    const report: ImportCapabilityReport = {
      format: 'chordpro',
      sourceFileName: fileName,
      ...buckets
    }

    const song: ImportedSong = {
      title,
      artist,
      composer,
      isFavorite: false,
      tagNames,
      structure,
      projectedLyrics: structure.version.projectedLyrics,
      projectedVerseArrangement: structure.version.projectedVerseArrangement,
      meta
    }

    return { songs: [song], report }
  },
  export(input: ExportSongInput): SongExportResult {
    const degradations: ExportDegradationItem[] = []
    const lines: string[] = []

    lines.push(`{title: ${input.title}}`)
    if (input.artist) lines.push(`{artist: ${input.artist}}`)
    if (input.composer) lines.push(`{composer: ${input.composer}}`)
    if (input.tagNames && input.tagNames.length > 0) {
      lines.push(`{tags: ${input.tagNames.join(', ')}}`)
    }

    const meta = input.structure.version.meta
    if (meta.originalKey) lines.push(`{key: ${meta.originalKey}}`)
    if (meta.tempoBpm !== null && meta.tempoBpm !== undefined) {
      lines.push(`{tempo: ${meta.tempoBpm}}`)
    }
    if (meta.timeSignature) lines.push(`{time: ${meta.timeSignature}}`)
    lines.push('')

    const arrangement =
      input.structure.arrangements.find((a) => a.isDefault) ?? input.structure.arrangements[0]
    const orderedOccurrenceIds = arrangement?.orderedOccurrenceIds ?? []
    const occurrences = orderedOccurrenceIds
      .map((id) => input.structure.occurrences.find((o) => o.id === id))
      .filter(<T>(x: T | undefined): x is T => Boolean(x))

    const definitionsById = new Map(input.structure.definitions.map((d) => [d.id, d]))
    const linesByDef = new Map<string, typeof input.structure.lines>()
    for (const line of input.structure.lines) {
      const arr = linesByDef.get(line.definitionId) ?? []
      arr.push(line)
      linesByDef.set(line.definitionId, arr)
    }
    for (const arr of linesByDef.values()) arr.sort((a, b) => a.ordinal - b.ordinal)

    const chordsByLine = new Map<string, typeof input.structure.chords>()
    for (const chord of input.structure.chords) {
      const arr = chordsByLine.get(chord.lineId) ?? []
      arr.push(chord)
      chordsByLine.set(chord.lineId, arr)
    }

    for (const occ of occurrences) {
      const def = definitionsById.get(occ.definitionId)
      if (!def) continue
      const directive =
        def.type === 'verse'
          ? 'start_of_verse'
          : def.type === 'chorus'
            ? 'start_of_chorus'
            : def.type === 'bridge'
              ? 'start_of_bridge'
              : def.type === 'tag'
                ? 'start_of_tag'
                : 'start_of_verse'
      const endDirective = directive.replace('start_of_', 'end_of_')
      if (def.type === 'outro') {
        lines.push('{outro}')
      } else {
        lines.push(`{${directive}${def.label ? `: ${def.label}` : ''}}`)
      }

      const defLines = linesByDef.get(def.id) ?? []
      for (const line of defLines) {
        const chords = (chordsByLine.get(line.id) ?? []).slice()
        // Insert chord tokens by descending offset for lyric_range; report anything else.
        const inline = chords
          .filter((c) => c.anchor.kind === 'lyric_range')
          .sort(
            (a, b) =>
              (b.anchor.kind === 'lyric_range' ? b.anchor.startOffset : 0) -
              (a.anchor.kind === 'lyric_range' ? a.anchor.startOffset : 0)
          )
        let rendered = line.displayText
        for (const c of inline) {
          if (c.anchor.kind !== 'lyric_range') continue
          const offset = Math.min(c.anchor.startOffset, rendered.length)
          const token = renderChord(c.chord, 'letter')
          rendered = `${rendered.slice(0, offset)}[${token}]${rendered.slice(offset)}`
        }
        lines.push(rendered)

        for (const c of chords) {
          if (c.anchor.kind === 'beat') {
            degradations.push({
              feature: 'beat-anchored chord',
              reason: `ChordPro cannot represent beat/measure anchors (chord ${c.chord.sourceToken})`
            })
          } else if (c.anchor.kind === 'line_boundary') {
            degradations.push({
              feature: 'line-boundary chord',
              reason: `ChordPro cannot represent line-boundary chords (chord ${c.chord.sourceToken}); write with lyric-range anchor instead`
            })
          }
        }
      }

      if (def.type !== 'outro') {
        lines.push(`{${endDirective}}`)
      }
      lines.push('')
    }

    const content = lines.join('\n').trim() + '\n'
    const report: ExportDegradationReport = {
      format: 'chordpro',
      items: degradations
    }
    return { content, report }
  }
}
