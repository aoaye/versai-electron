import type { NoteBlock, NoteSection, ServiceNoteDocument } from './types'

function blockMarkdown(block: NoteBlock): string {
  switch (block.kind) {
    case 'claim': {
      const flag = block.claim.unsupported ? ' _(unsupported)_' : ''
      const cites = block.claim.evidenceIds.join(', ')
      return `- ${block.claim.text}${flag} [evidence: ${cites}]`
    }
    case 'factual_list': {
      const ids = block.factualList.factOccurrenceIds.join(', ')
      return `- ${block.factualList.listKind} list: ${ids || '(empty)'}`
    }
    case 'exact_quote':
      return `- > ${block.exactQuote.quoteText} [fact: ${block.exactQuote.factOccurrenceId}]`
    case 'manual_locked':
      return `- **Manual:** ${block.manual.text}`
    case 'uncertainty':
      return `- _Uncertainty:_ ${block.uncertainty.text}`
    default:
      return ''
  }
}

function sectionMarkdown(section: NoteSection): string {
  const heading = section.level === 'SERVICE' ? '##' : section.level === 'SERMON' ? '###' : '####'
  const lines = [
    `${heading} ${section.title}`,
    '',
    `Level: ${section.level} · ${section.startServiceUs}–${section.endServiceUs} µs`,
    ''
  ]
  if (section.childSectionIds.length > 0) {
    lines.push(`Children: ${section.childSectionIds.join(', ')}`, '')
  }
  for (const block of section.blocks) {
    lines.push(blockMarkdown(block))
  }
  lines.push('')
  return lines.join('\n')
}

/** Local Markdown export — no upload. */
export function exportNotesMarkdown(doc: ServiceNoteDocument): string {
  const lines = [
    `# Service notes (${doc.status})`,
    '',
    `Document: ${doc.id}`,
    `Run: ${doc.serviceRunId}`,
    `Config: ${doc.configVersion}`,
    `Provenance: ${doc.provenance.taskId}@${doc.provenance.configVersion}`,
    '',
    '## Evidence source hashes',
    ''
  ]
  for (const [key, value] of Object.entries(doc.provenance.sourceHashes)) {
    lines.push(`- ${key}: ${value}`)
  }
  lines.push('')
  for (const section of doc.sections) {
    lines.push(sectionMarkdown(section))
  }
  return lines.join('\n').trim() + '\n'
}

/** Local JSON export with stable evidence refs — no upload. */
export function exportNotesJson(doc: ServiceNoteDocument): string {
  return `${JSON.stringify(doc, null, 2)}\n`
}
