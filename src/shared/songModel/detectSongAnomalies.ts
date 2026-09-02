import { ARRANGEMENT_CODE } from '../lyrics/parseLyricsIntoSections'
import type { AnomalyCode } from '../structuredGeneration/tasks/anomalyClassification'
import {
  buildFindingKey,
  type AnomalyReviewScanResult,
  type SongAnomalyEvidence,
  type SongAnomalyFinding
} from './anomalyReviewTypes'
import {
  buildSourceDocumentFromStructure,
  sourceSpanIdForLine
} from './buildSourceDocumentFromEditor'
import type { PersistedSongStructure } from './types'

const LONG_LINE_THRESHOLD = 120

function evidenceBase(
  structure: PersistedSongStructure,
  songId: string
): Omit<SongAnomalyEvidence, 'sourceSpanIds'> {
  return {
    songId,
    songVersionId: structure.version.id
  }
}

function addLongLineFindings(
  structure: PersistedSongStructure,
  songId: string,
  findings: SongAnomalyFinding[]
): void {
  for (const line of structure.lines) {
    if (line.displayText.length <= LONG_LINE_THRESHOLD) continue
    const sourceSpanIds = [sourceSpanIdForLine(line.id)]
    findings.push({
      findingKey: buildFindingKey({ code: 'long_line', sourceSpanIds }),
      code: 'long_line',
      severity: line.displayText.length > LONG_LINE_THRESHOLD * 2 ? 'warning' : 'info',
      title: 'Unusually long line',
      explanation: `Line exceeds ${LONG_LINE_THRESHOLD} characters and may overflow projection.`,
      evidence: {
        ...evidenceBase(structure, songId),
        definitionId: line.definitionId,
        lineId: line.id,
        sourceSpanIds
      },
      ambiguous: false
    })
  }
}

function addDuplicateSectionFindings(
  structure: PersistedSongStructure,
  songId: string,
  findings: SongAnomalyFinding[]
): void {
  const byHash = new Map<string, typeof structure.definitions>()
  for (const def of structure.definitions) {
    const list = byHash.get(def.contentHash) ?? []
    list.push(def)
    byHash.set(def.contentHash, list)
  }

  for (const defs of byHash.values()) {
    if (defs.length < 2) continue
    const types = new Set(defs.map((def) => def.type))
    if (types.size <= 1) continue
    const sourceSpanIds = structure.lines
      .filter((line) => defs.some((def) => def.id === line.definitionId))
      .map((line) => sourceSpanIdForLine(line.id))
    findings.push({
      findingKey: buildFindingKey({ code: 'duplicate_section', sourceSpanIds }),
      code: 'duplicate_section',
      severity: 'warning',
      title: 'Duplicate section content with different types',
      explanation: 'The same lyric content appears under more than one section type.',
      evidence: {
        ...evidenceBase(structure, songId),
        definitionId: defs[0]?.id,
        sourceSpanIds
      },
      ambiguous: types.size > 2
    })
  }
}

function addSectionVariantFindings(
  structure: PersistedSongStructure,
  songId: string,
  findings: SongAnomalyFinding[]
): void {
  for (const def of structure.definitions) {
    const labels = new Set(
      structure.occurrences
        .filter((occ) => occ.definitionId === def.id)
        .map((occ) => occ.label.trim())
        .filter(Boolean)
    )
    if (labels.size <= 1) continue
    const sourceSpanIds = structure.lines
      .filter((line) => line.definitionId === def.id)
      .map((line) => sourceSpanIdForLine(line.id))
    findings.push({
      findingKey: buildFindingKey({ code: 'inconsistent_label', sourceSpanIds }),
      code: 'inconsistent_label',
      severity: 'info',
      title: 'Section label variant',
      explanation: 'Repeated section content uses different labels across occurrences.',
      evidence: {
        ...evidenceBase(structure, songId),
        definitionId: def.id,
        sourceSpanIds
      },
      ambiguous: true
    })
  }
}

function addLabelConsistencyFindings(
  structure: PersistedSongStructure,
  songId: string,
  findings: SongAnomalyFinding[]
): void {
  for (const occ of structure.occurrences) {
    const def = structure.definitions.find((entry) => entry.id === occ.definitionId)
    if (!def || !occ.label.trim()) continue
    const expectedPrefix = ARRANGEMENT_CODE[def.type]
    if (!expectedPrefix) continue
    const normalized = occ.label.replace(/\s+/g, '').toLowerCase()
    const typeToken = def.type.toLowerCase()
    if (normalized.includes(typeToken) || normalized.startsWith(expectedPrefix.toLowerCase()))
      continue
    const lines = structure.lines.filter((line) => line.definitionId === def.id)
    const sourceSpanIds = lines.map((line) => sourceSpanIdForLine(line.id))
    findings.push({
      findingKey: buildFindingKey({ code: 'inconsistent_label', sourceSpanIds }),
      code: 'inconsistent_label',
      severity: 'info',
      title: 'Label may not match section type',
      explanation: `Occurrence label "${occ.label}" does not match section type "${def.type}".`,
      evidence: {
        ...evidenceBase(structure, songId),
        definitionId: def.id,
        occurrenceId: occ.id,
        sourceSpanIds
      },
      ambiguous: true
    })
  }
}

function addSuspiciousGapFindings(
  structure: PersistedSongStructure,
  songId: string,
  findings: SongAnomalyFinding[]
): void {
  for (const line of structure.lines) {
    if (line.displayText.trim().length > 0) continue
    const sourceSpanIds = [sourceSpanIdForLine(line.id)]
    findings.push({
      findingKey: buildFindingKey({ code: 'suspicious_gap', sourceSpanIds }),
      code: 'suspicious_gap',
      severity: 'info',
      title: 'Empty lyric line',
      explanation: 'Blank line inside a section may indicate an import gap or missing text.',
      evidence: {
        ...evidenceBase(structure, songId),
        definitionId: line.definitionId,
        lineId: line.id,
        sourceSpanIds
      },
      ambiguous: false
    })
  }
}

export function detectSongAnomalies(
  structure: PersistedSongStructure,
  songId: string
): Omit<AnomalyReviewScanResult, 'versionSuggestions'> {
  const findings: SongAnomalyFinding[] = []
  addLongLineFindings(structure, songId, findings)
  addDuplicateSectionFindings(structure, songId, findings)
  addSectionVariantFindings(structure, songId, findings)
  addLabelConsistencyFindings(structure, songId, findings)
  addSuspiciousGapFindings(structure, songId, findings)

  const deduped = new Map<string, SongAnomalyFinding>()
  for (const finding of findings) {
    if (!deduped.has(finding.findingKey)) deduped.set(finding.findingKey, finding)
  }

  const source = buildSourceDocumentFromStructure(structure)
  return {
    sourceHash: source.hash,
    anomalies: [...deduped.values()]
  }
}

export function mergeAnomalyClassification(
  base: SongAnomalyFinding[],
  classified: Array<{ code: AnomalyCode; sourceSpanIds: string[]; explanation: string }>
): SongAnomalyFinding[] {
  const bySpanKey = new Map(
    base.filter((entry) => entry.ambiguous).map((entry) => [entry.findingKey, entry])
  )
  for (const entry of classified) {
    const key = buildFindingKey({ code: entry.code, sourceSpanIds: entry.sourceSpanIds })
    const existing = bySpanKey.get(key)
    if (existing) {
      existing.explanation = entry.explanation
      existing.code = entry.code
    }
  }
  return base
}
