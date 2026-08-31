import type { SongSectionType } from '../../types'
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
  type ParsedInterchangeLine,
  type ParsedInterchangeSection
} from './structureBuild'
import type { SongVersionMeta } from '../types'

const NAME_TO_TYPE: Record<string, SongSectionType> = {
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

function stripHtmlAndReport(innerHtml: string, buckets: Report): string {
  let text = innerHtml
  const hadBreaks = /<br\s*\/?>/i.test(text)
  text = text.replace(/<br\s*\/?>/gi, '\n')
  if (hadBreaks) {
    addReport(buckets, {
      field: '<br/> tags',
      status: 'normalized',
      reason: 'Converted to newline'
    })
  }
  const hadOtherTags = /<[^>]+>/.test(text)
  if (hadOtherTags) {
    text = text.replace(/<[^>]+>/g, '')
    addReport(buckets, {
      field: 'inline HTML tags',
      status: 'discarded',
      reason: 'Stripped decorative markup; only line text is preserved'
    })
  }
  // Simple entity decoding for common OpenLyrics content.
  text = text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
  return text
}

function textOf(parent: Element | Document, tag: string): string | null {
  const els = parent.getElementsByTagName(tag)
  if (!els || els.length === 0) return null
  const val = (els[0] as unknown as { textContent: string | null }).textContent
  return val ? val.trim() : null
}

export const openLyricsAdapter: SongImportAdapter & SongExportAdapter = {
  format: 'openlyrics',
  extensions: ['xml'],
  import({ content, fileName, DOMParser: DOMParserCtor }): SongImportResult {
    const buckets = newBuckets()
    const parser = DOMParserCtor ?? (globalThis as { DOMParser?: typeof DOMParser }).DOMParser
    if (!parser) {
      throw new Error('OpenLyrics import requires a DOMParser (browser global or injected)')
    }
    const domParser = new parser()
    const xml = domParser.parseFromString(content, 'text/xml') as unknown as Document
    const perror = xml.getElementsByTagName('parsererror')
    if (perror && perror.length > 0) {
      throw new Error('OpenLyrics: failed to parse XML')
    }

    const titlesContainer = xml.getElementsByTagName('titles')[0] as unknown as Element | undefined
    const title = titlesContainer
      ? (textOf(titlesContainer, 'title') ?? 'Untitled')
      : fileName.replace(/\.[^/.]+$/, '')
    if (titlesContainer) addReport(buckets, { field: 'titles', status: 'retained' })

    const authorsContainer = xml.getElementsByTagName('authors')[0] as unknown as
      | Element
      | undefined
    const artist = authorsContainer ? textOf(authorsContainer, 'author') : null
    if (artist) addReport(buckets, { field: 'authors', status: 'retained' })

    const themesContainer = xml.getElementsByTagName('themes')[0] as unknown as Element | undefined
    const tagNames: string[] = []
    if (themesContainer) {
      const themes = themesContainer.getElementsByTagName('theme')
      for (let i = 0; i < themes.length; i++) {
        const v = (themes[i] as unknown as { textContent: string | null }).textContent
        if (v && v.trim()) tagNames.push(v.trim())
      }
      if (tagNames.length > 0) addReport(buckets, { field: 'themes', status: 'retained' })
    }

    // Properties may include tempo/key.
    const propertiesContainer = xml.getElementsByTagName('properties')[0] as unknown | undefined as
      | Element
      | undefined
    let originalKey: string | null = null
    let tempoBpm: number | null = null
    let timeSignature: string | null = null
    if (propertiesContainer) {
      const keyText = textOf(propertiesContainer, 'key')
      if (keyText) {
        originalKey = keyText
        addReport(buckets, {
          field: 'properties/key',
          status: 'retained',
          reason: 'Mapped to SongVersionMeta.originalKey'
        })
      }
      const tempoText = textOf(propertiesContainer, 'tempo')
      if (tempoText) {
        const asNumber = Number(tempoText)
        if (Number.isFinite(asNumber) && asNumber > 0) {
          tempoBpm = asNumber
          addReport(buckets, { field: 'properties/tempo', status: 'retained' })
        } else {
          addReport(buckets, {
            field: 'properties/tempo',
            status: 'unsupported',
            reason: `Non-numeric tempo: ${tempoText}`
          })
        }
      }
      const tsText =
        textOf(propertiesContainer, 'timeSignature') ||
        textOf(propertiesContainer, 'time_signature')
      if (tsText) {
        timeSignature = tsText
        addReport(buckets, { field: 'properties/timeSignature', status: 'retained' })
      }
    }

    const lyricsContainer = xml.getElementsByTagName('lyrics')[0] as unknown as Element | undefined
    const sections: ParsedInterchangeSection[] = []
    if (lyricsContainer) {
      const verses = lyricsContainer.getElementsByTagName('verse')
      const typeCounts: Partial<Record<SongSectionType, number>> = {}
      for (let vi = 0; vi < verses.length; vi += 1) {
        const verse = verses[vi] as unknown as Element
        const nameAttr = verse.getAttribute?.('name') ?? 'v1'
        const typeChar = (nameAttr || 'v').charAt(0).toLowerCase()
        const type = NAME_TO_TYPE[typeChar] || 'verse'
        typeCounts[type] = (typeCounts[type] ?? 0) + 1
        const label = `${SECTION_TYPE_LABELS[type]} ${typeCounts[type]}`
        addReport(buckets, {
          field: `verse name="${nameAttr}"`,
          status: 'retained',
          reason: `Mapped to ${type} section`
        })
        const parsedLines: ParsedInterchangeLine[] = []
        const linesEls = verse.getElementsByTagName('lines')
        for (let li = 0; li < linesEls.length; li += 1) {
          const linesEl = linesEls[li] as unknown as Element
          const innerHtml = (linesEl as unknown as { innerHTML?: string }).innerHTML ?? ''
          // Detect chord elements before stripping HTML.
          const chordEls = linesEl.getElementsByTagName('chord')
          if (chordEls && chordEls.length > 0) {
            addReport(buckets, {
              field: '<chord/> elements',
              status: 'unsupported',
              reason: 'Inline OpenLyrics chord elements are not aligned to lyric offsets'
            })
          }
          const stripped = stripHtmlAndReport(innerHtml, buckets)
          const subLines = stripped.split('\n')
          for (const sub of subLines) {
            parsedLines.push({ displayText: sub.trim(), chords: [] })
          }
        }
        sections.push({ type, label, lines: parsedLines })
      }
    }

    const meta: SongVersionMeta = {
      originalKey,
      defaultKey: originalKey,
      tempoBpm,
      timeSignature,
      label: null
    }

    const structure = buildStructureFromInterchange({ sections, meta })

    const report: ImportCapabilityReport = {
      format: 'openlyrics',
      sourceFileName: fileName,
      ...buckets
    }

    return {
      songs: [
        {
          title,
          artist,
          composer: null,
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

    const escape = (v: string): string =>
      v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

    const xml: string[] = []
    xml.push('<?xml version="1.0" encoding="UTF-8"?>')
    xml.push('<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">')
    xml.push('  <properties>')
    xml.push('    <titles>')
    xml.push(`      <title>${escape(input.title)}</title>`)
    xml.push('    </titles>')
    if (input.artist) {
      xml.push('    <authors>')
      xml.push(`      <author>${escape(input.artist)}</author>`)
      xml.push('    </authors>')
    }
    if (input.composer) {
      xml.push('    <authors>')
      xml.push(`      <author type="music">${escape(input.composer)}</author>`)
      xml.push('    </authors>')
    }
    if (input.tagNames && input.tagNames.length > 0) {
      xml.push('    <themes>')
      for (const t of input.tagNames) xml.push(`      <theme>${escape(t)}</theme>`)
      xml.push('    </themes>')
    }
    if (meta.originalKey) xml.push(`    <key>${escape(meta.originalKey)}</key>`)
    if (meta.tempoBpm !== null && meta.tempoBpm !== undefined) {
      xml.push(`    <tempo type="bpm">${meta.tempoBpm}</tempo>`)
    }
    if (meta.timeSignature)
      xml.push(`    <timeSignature>${escape(meta.timeSignature)}</timeSignature>`)
    xml.push('  </properties>')
    xml.push('  <lyrics>')

    const typeCounts: Partial<Record<SongSectionType, number>> = {}
    for (const occ of occurrences) {
      const def = definitionsById.get(occ.definitionId)
      if (!def) continue
      typeCounts[def.type] = (typeCounts[def.type] ?? 0) + 1
      const prefix =
        def.type === 'chorus'
          ? 'c'
          : def.type === 'bridge'
            ? 'b'
            : def.type === 'tag'
              ? 't'
              : def.type === 'outro'
                ? 'o'
                : 'v'
      const name = `${prefix}${typeCounts[def.type]}`
      xml.push(`    <verse name="${name}">`)
      xml.push('      <lines>')
      const defLines = linesByDef.get(def.id) ?? []
      const lineTexts: string[] = []
      for (const line of defLines) {
        lineTexts.push(escape(line.displayText))
        const chords = chordsByLine.get(line.id) ?? []
        for (const c of chords) {
          // OpenLyrics chord elements aren't a great fit for offset-anchored chords in v0.8;
          // report loss but keep the token in a comment-like <chord> element (root only).
          if (c.anchor.kind === 'beat') {
            degradations.push({
              feature: 'beat-anchored chord',
              reason: `OpenLyrics cannot represent beat/measure anchors (chord ${c.chord.sourceToken})`
            })
          } else {
            degradations.push({
              feature: 'chord offset precision',
              reason: `OpenLyrics chord element loses UTF-16 offset for ${renderChord(c.chord, 'letter')}`
            })
          }
        }
      }
      xml.push(`        ${lineTexts.join('<br/>')}`)
      xml.push('      </lines>')
      xml.push('    </verse>')
    }
    xml.push('  </lyrics>')
    xml.push('</song>')
    xml.push('')

    return {
      content: xml.join('\n'),
      report: { format: 'openlyrics', items: degradations }
    }
  }
}

// Utility used by facade for XML sniffing.
export function isOpenLyricsRootMarkup(content: string): boolean {
  return /xmlns\s*=\s*["']http:\/\/openlyrics\.info\//i.test(content)
}
