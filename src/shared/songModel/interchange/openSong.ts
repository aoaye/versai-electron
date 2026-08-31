import type { SongSectionType } from '../../types'
import { parseChordSymbol } from '../chordParse'
import { renderChord } from '../chordRender'
import { SECTION_TYPE_LABELS } from '../../lyrics/parseLyricsIntoSections'
import type {
  ExportDegradationItem,
  ExportSongInput,
  ImportCapabilityReport,
  ImportReportItem,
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

const OS_SECTION_MAP: Record<string, SongSectionType> = {
  v: 'verse',
  c: 'chorus',
  b: 'bridge',
  t: 'tag',
  o: 'outro'
}

interface Report {
  retained: ImportReportItem[]
  normalized: ImportReportItem[]
  unsupported: ImportReportItem[]
  discarded: ImportReportItem[]
  items: ImportReportItem[]
}

function newBuckets(): Report {
  return { retained: [], normalized: [], unsupported: [], discarded: [], items: [] }
}

function addReport(buckets: Report, item: ImportReportItem): void {
  buckets[item.status].push(item)
  buckets.items.push(item)
}

interface WorkingSection {
  type: SongSectionType
  label: string
  lines: ParsedInterchangeLine[]
}

/**
 * Parse OpenSong `.  C     F` chord tab lines. Returns a list of `{ token, column }` pairs.
 */
function parseOpenSongChordLine(chordLine: string): Array<{ token: string; column: number }> {
  const withoutMarker = chordLine.startsWith('.') ? chordLine.slice(1) : chordLine
  // Base column offset of the withoutMarker inside the chord line, so the "." itself doesn't count.
  const baseColumn = chordLine.startsWith('.') ? 1 : 0
  const result: Array<{ token: string; column: number }> = []
  let i = 0
  while (i < withoutMarker.length) {
    if (/\s/.test(withoutMarker[i])) {
      i += 1
      continue
    }
    const start = i
    while (i < withoutMarker.length && !/\s/.test(withoutMarker[i])) i += 1
    const token = withoutMarker.slice(start, i)
    result.push({ token, column: baseColumn + start })
  }
  return result
}

function pushLine(section: WorkingSection, line: ParsedInterchangeLine): void {
  section.lines.push(line)
}

function flushSection(sections: WorkingSection[], section: WorkingSection | null): void {
  if (!section) return
  const hasContent =
    section.lines.length > 0 &&
    section.lines.some((l) => l.displayText.length > 0 || l.chords.length > 0)
  if (!hasContent) return
  while (
    section.lines.length > 1 &&
    section.lines[section.lines.length - 1].displayText === '' &&
    section.lines[section.lines.length - 1].chords.length === 0
  ) {
    section.lines.pop()
  }
  sections.push(section)
}

function parseOpenSongXml(content: string, DOMParserCtor: typeof DOMParser): Document | null {
  const parser = new DOMParserCtor()
  const doc = parser.parseFromString(content, 'text/xml') as unknown as Document
  const parserError = doc.getElementsByTagName('parsererror')
  if (parserError && parserError.length > 0) return null
  return doc
}

function firstText(doc: Document | Element, tagName: string): string | null {
  const els = doc.getElementsByTagName(tagName)
  if (!els || els.length === 0) return null
  const value = (els[0] as unknown as { textContent: string | null }).textContent
  return value ? value.trim() : null
}

export const openSongAdapter: SongImportAdapter & SongExportAdapter = {
  format: 'opensong',
  extensions: ['xml'],
  import({ content, fileName, DOMParser: DOMParserCtor }): SongImportResult {
    const buckets = newBuckets()
    const parser = DOMParserCtor ?? (globalThis as { DOMParser?: typeof DOMParser }).DOMParser
    if (!parser) {
      throw new Error('OpenSong import requires a DOMParser (browser global or injected)')
    }
    const xml = parseOpenSongXml(content, parser)
    if (!xml) {
      throw new Error('OpenSong: failed to parse XML')
    }
    if (!xml.getElementsByTagName('song') || xml.getElementsByTagName('song').length === 0) {
      throw new Error('OpenSong: missing <song> root element')
    }

    const title = firstText(xml, 'title') || fileName.replace(/\.[^/.]+$/, '')
    const artist = firstText(xml, 'author') || firstText(xml, 'artist')
    if (artist) addReport(buckets, { field: 'author element', status: 'retained' })
    const composer = firstText(xml, 'composer')
    if (composer) addReport(buckets, { field: 'composer element', status: 'retained' })
    const theme = firstText(xml, 'theme') || ''
    const tagNames = theme
      ? theme
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : []
    if (tagNames.length > 0) addReport(buckets, { field: 'theme element', status: 'retained' })

    const key = firstText(xml, 'key')
    if (key) addReport(buckets, { field: 'key element', status: 'retained' })
    const tempoRaw = firstText(xml, 'tempo')
    const tempoBpm = tempoRaw ? Number(tempoRaw) : null
    if (tempoBpm !== null && Number.isFinite(tempoBpm)) {
      addReport(buckets, { field: 'tempo element', status: 'retained' })
    }
    const timeSignature = firstText(xml, 'time_sig') || firstText(xml, 'timesig')

    const rawLyricsElement = xml.getElementsByTagName('lyrics')[0]
    const rawLyrics = rawLyricsElement
      ? ((rawLyricsElement as unknown as { textContent: string | null }).textContent ?? '')
      : ''

    const sections: WorkingSection[] = []
    let currentSection: WorkingSection | null = null
    const typeCounts: Partial<Record<SongSectionType, number>> = {}

    const ensureSection = (type: SongSectionType, labelOverride?: string): WorkingSection => {
      flushSection(sections, currentSection)
      typeCounts[type] = (typeCounts[type] ?? 0) + 1
      const label = labelOverride ?? `${SECTION_TYPE_LABELS[type]} ${typeCounts[type]}`
      currentSection = { type, label, lines: [] }
      return currentSection
    }

    const rawLines = rawLyrics.replace(/\r\n/g, '\n').split('\n')
    let pendingChords: Array<{ token: string; column: number }> | null = null
    let pendingChordsLineNo = 0

    for (let li = 0; li < rawLines.length; li += 1) {
      const rawLine = rawLines[li]
      const trimmed = rawLine.trim()
      if (!trimmed) {
        // Blank line inside a section preserves stanza spacing.
        // Do NOT clear pendingChords — OpenSong often separates `.` tabs from lyrics
        // with blank lines; clearing would silently drop those chords.
        if (currentSection && currentSection.lines.length > 0) {
          pushLine(currentSection, { displayText: '', chords: [] })
        }
        continue
      }

      // Section header e.g. [V1], [C], [Bridge]
      const sectionMatch = trimmed.match(/^\[([VvCcBbTtOo])\d*.*\]$/)
      if (sectionMatch) {
        const typeChar = sectionMatch[1].toLowerCase()
        const type = OS_SECTION_MAP[typeChar] || 'verse'
        ensureSection(type)
        addReport(buckets, {
          field: `section marker ${trimmed}`,
          status: 'retained',
          reason: `Mapped to ${type} section`,
          line: li + 1
        })
        pendingChords = null
        continue
      }

      if (trimmed.startsWith('.')) {
        pendingChords = parseOpenSongChordLine(rawLine)
        pendingChordsLineNo = li + 1
        continue
      }

      // Regular lyric line — strip any leading OpenSong marker char (usually ' ' or digit) and
      // any additional leading whitespace, shifting chord offsets so anchors land on the same
      // character in the trimmed display text.
      const leadingChar = rawLine.match(/^([ \d])(.*)$/)
      const afterMarker = leadingChar ? leadingChar[2] : rawLine
      const trimmedLeading = afterMarker.match(/^\s*/)?.[0].length ?? 0
      const displayText = afterMarker.slice(trimmedLeading)
      // Total offset from the raw line to the start of displayText.
      const totalStripped = (leadingChar ? 1 : 0) + trimmedLeading

      if (!currentSection) {
        currentSection = { type: 'verse', label: `${SECTION_TYPE_LABELS.verse} 1`, lines: [] }
        typeCounts.verse = 1
      }

      const chords: ParsedInterchangeChord[] = []
      if (pendingChords) {
        for (const c of pendingChords) {
          const parsed = parseChordSymbol(c.token)
          const offsetInDisplay = c.column - totalStripped
          if (offsetInDisplay < 0 || offsetInDisplay > displayText.length) {
            chords.push({
              sourceToken: c.token,
              parsed,
              anchor: { kind: 'line_boundary', position: 'after' }
            })
            addReport(buckets, {
              field: `chord ${c.token}`,
              status: 'normalized',
              reason: 'Chord column outside lyric line; anchored to line boundary',
              line: pendingChordsLineNo
            })
          } else {
            chords.push({
              sourceToken: c.token,
              parsed,
              anchor: {
                kind: 'lyric_range',
                startOffset: offsetInDisplay,
                endOffset: offsetInDisplay
              }
            })
            addReport(buckets, {
              field: `chord ${c.token}`,
              status: 'normalized',
              reason: 'OpenSong chord tab retained as lyric-range anchor',
              line: pendingChordsLineNo
            })
          }
        }
        pendingChords = null
      }

      pushLine(currentSection, { displayText: displayText.trimEnd(), chords })
    }

    // Trailing pending chord line with no following lyric.
    if (pendingChords && pendingChords.length > 0 && currentSection) {
      for (const c of pendingChords) {
        const parsed = parseChordSymbol(c.token)
        currentSection.lines.push({
          displayText: '',
          chords: [
            {
              sourceToken: c.token,
              parsed,
              anchor: { kind: 'line_boundary', position: 'before' }
            }
          ]
        })
        addReport(buckets, {
          field: `chord ${c.token}`,
          status: 'normalized',
          reason: 'Unpaired chord line — kept as line-boundary anchor',
          line: pendingChordsLineNo
        })
      }
    }

    flushSection(sections, currentSection)

    const meta: SongVersionMeta = {
      originalKey: key,
      defaultKey: key,
      tempoBpm: tempoBpm !== null && Number.isFinite(tempoBpm) ? tempoBpm : null,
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
      format: 'opensong',
      sourceFileName: fileName,
      ...buckets
    }

    return {
      songs: [
        {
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
      ],
      report
    }
  },
  export(input: ExportSongInput): SongExportResult {
    const degradations: ExportDegradationItem[] = []
    const meta = input.structure.version.meta

    const arrangement =
      input.structure.arrangements.find((a) => a.isDefault) ?? input.structure.arrangements[0]
    const occurrences = (arrangement?.orderedOccurrenceIds ?? [])
      .map((id) => input.structure.occurrences.find((o) => o.id === id))
      .filter(<T>(x: T | undefined): x is T => Boolean(x))

    const definitionsById = new Map(input.structure.definitions.map((d) => [d.id, d]))
    const linesByDef = new Map<string, typeof input.structure.lines>()
    for (const l of input.structure.lines) {
      const arr = linesByDef.get(l.definitionId) ?? []
      arr.push(l)
      linesByDef.set(l.definitionId, arr)
    }
    for (const arr of linesByDef.values()) arr.sort((a, b) => a.ordinal - b.ordinal)
    const chordsByLine = new Map<string, typeof input.structure.chords>()
    for (const c of input.structure.chords) {
      const arr = chordsByLine.get(c.lineId) ?? []
      arr.push(c)
      chordsByLine.set(c.lineId, arr)
    }

    const typeCounts: Partial<Record<SongSectionType, number>> = {}
    const lyricSections: string[] = []
    for (const occ of occurrences) {
      const def = definitionsById.get(occ.definitionId)
      if (!def) continue
      typeCounts[def.type] = (typeCounts[def.type] ?? 0) + 1
      const marker =
        def.type === 'verse'
          ? `V${typeCounts.verse}`
          : def.type === 'chorus'
            ? 'C'
            : def.type === 'bridge'
              ? 'B'
              : def.type === 'tag'
                ? 'T'
                : def.type === 'outro'
                  ? 'O'
                  : 'V'
      const sectionLines: string[] = [`[${marker}]`]

      const defLines = linesByDef.get(def.id) ?? []
      for (const line of defLines) {
        const chords = (chordsByLine.get(line.id) ?? []).slice()
        const lyricRange = chords.filter((c) => c.anchor.kind === 'lyric_range')
        const boundary = chords.filter((c) => c.anchor.kind === 'line_boundary')
        for (const c of chords) {
          if (c.anchor.kind === 'beat') {
            degradations.push({
              feature: 'beat-anchored chord',
              reason: `OpenSong cannot represent beat/measure anchors (chord ${c.chord.sourceToken})`
            })
          }
        }
        // Chord tab line above lyric (lyric_range and line_boundary at column 0).
        const tabChords = [
          ...lyricRange,
          ...boundary.map((c) => ({
            ...c,
            anchor: { kind: 'lyric_range' as const, startOffset: 0, endOffset: 0 }
          }))
        ]
        if (boundary.length > 0) {
          for (const c of boundary) {
            degradations.push({
              feature: 'line-boundary chord',
              reason: `OpenSong exports line-boundary chord ${c.chord.sourceToken} as a column-0 tab (normalized)`
            })
          }
        }
        if (tabChords.length > 0) {
          // OpenSong indents by 1 space so `.` is the marker column.
          const displayOffset = 1
          const chars: string[] = []
          const sorted = tabChords.slice().sort((a, b) => {
            const ao = a.anchor.kind === 'lyric_range' ? a.anchor.startOffset : 0
            const bo = b.anchor.kind === 'lyric_range' ? b.anchor.startOffset : 0
            return ao - bo
          })
          for (const c of sorted) {
            const offset = c.anchor.kind === 'lyric_range' ? c.anchor.startOffset : 0
            const token = renderChord(c.chord, 'letter')
            const column = displayOffset + offset
            while (chars.length < column) chars.push(' ')
            for (const ch of token) chars.push(ch)
            chars.push(' ')
          }
          sectionLines.push(`.${chars.join('').trimEnd()}`)
        }
        sectionLines.push(` ${line.displayText}`)
      }
      lyricSections.push(sectionLines.join('\n'))
    }

    const escape = (v: string): string =>
      v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

    const xmlLines: string[] = []
    xmlLines.push('<?xml version="1.0" encoding="UTF-8"?>')
    xmlLines.push('<song>')
    xmlLines.push(`  <title>${escape(input.title)}</title>`)
    if (input.artist) xmlLines.push(`  <author>${escape(input.artist)}</author>`)
    if (input.composer) xmlLines.push(`  <composer>${escape(input.composer)}</composer>`)
    if (input.tagNames && input.tagNames.length > 0) {
      xmlLines.push(`  <theme>${escape(input.tagNames.join(', '))}</theme>`)
    }
    if (meta.originalKey) xmlLines.push(`  <key>${escape(meta.originalKey)}</key>`)
    if (meta.tempoBpm !== null && meta.tempoBpm !== undefined) {
      xmlLines.push(`  <tempo>${meta.tempoBpm}</tempo>`)
    }
    if (meta.timeSignature) xmlLines.push(`  <time_sig>${escape(meta.timeSignature)}</time_sig>`)
    xmlLines.push('  <lyrics>')
    xmlLines.push(escape(lyricSections.join('\n\n')))
    xmlLines.push('  </lyrics>')
    xmlLines.push('</song>')
    xmlLines.push('')

    return {
      content: xmlLines.join('\n'),
      report: { format: 'opensong', items: degradations }
    }
  }
}
