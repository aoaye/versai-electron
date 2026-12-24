import type { Database } from 'better-sqlite3'
import type { ArchiveContextMatch } from '../../shared/serviceArchive/contextMatches'
import { DEFAULT_BOOK_NAMES } from '../../shared/englishBookNames'
import { eligible, tokens, version } from './graphRepository'

const books = DEFAULT_BOOK_NAMES.map((name) => name.toLowerCase()).sort(
  (a, b) => b.length - a.length
)
function citationIn(query: string): string | null {
  const normalized = query
    .toLowerCase()
    .replace(/\s*:\s*/g, ':')
    .replace(/\s+/g, ' ')
  for (const book of books) {
    const hit = normalized.match(new RegExp('(?:^|\\s)(' + book + ' \\d+(?::\\d+)?)(?:$|\\s)'))
    if (hit) return hit[1]!
  }
  return null
}

// Match words within one entity first, then intersect entities by service.
// Thus "Romans 8" never combines Romans 12 with John 8 in the same service.
export function findContextMatches(db: Database, text: string): ArchiveContextMatch[] {
  const citation = citationIn(text)
  const words = tokens(text)
  if (!words.length || words.length > 12) return []
  const args: (string | number)[] = []
  const arms = words.map((word, i) => {
    const prefix = i === words.length - 1 && word.length >= 3 && !/^\d+$/.test(word)
    args.push(prefix ? word + '%' : word)
    return `SELECT node_id,${i} AS ord FROM kg_tokens WHERE token ${prefix ? 'LIKE' : '='} ?`
  })
  const rows = db
    .prepare(
      `WITH terms AS (${arms.join(' UNION ALL ')}),
 matched AS MATERIALIZED (
 SELECT n.id,n.kind,n.label,group_concat(DISTINCT t.ord) AS ords
 FROM terms t JOIN kg_nodes n ON n.id=t.node_id
 JOIN kg_local_scope l USING(workspace_id,campus_id,room_id)
 GROUP BY n.id LIMIT 1500
 ), hits AS (
 SELECT p.run_id AS serviceRunId,m.label,m.kind,m.ords,e.start_service_us AS startServiceUs,s.started_at
 FROM matched m JOIN kg_edges e ON e.to_id=m.id AND e.relation='evidence'
 JOIN kg_projection p ON p.id=e.projection_id
 JOIN archived_services a ON a.service_run_id=p.run_id
 JOIN service_runs s ON s.id=p.run_id
 WHERE p.version=? AND ${eligible}
 ORDER BY s.started_at DESC,p.run_id,e.start_service_us LIMIT 4000
 ) SELECT * FROM hits`
    )
    .all(...args, version) as (ArchiveContextMatch & { ords: string })[]
  const groups = new Map<string, typeof rows>()
  for (const row of rows) {
    const group = groups.get(row.serviceRunId) ?? []
    group.push(row)
    groups.set(row.serviceRunId, group)
  }
  const output: ArchiveContextMatch[] = []
  for (const group of groups.values()) {
    const best = new Map<string, (typeof rows)[number]>()
    for (const row of group) {
      const kind = ['verse', 'chapter', 'book'].includes(row.kind) ? 'scripture' : row.kind
      if (
        kind === 'scripture' &&
        citation &&
        row.label.toLowerCase() !== citation &&
        !row.label.toLowerCase().startsWith(citation + ':')
      )
        continue
      const prior = best.get(kind)
      if (!prior || prior.ords.split(',').length < row.ords.split(',').length)
        best.set(kind, { ...row, kind })
    }
    const covered = new Set([...best.values()].flatMap((r) => r.ords.split(',')))
    if (covered.size !== words.length || (citation && !best.has('scripture'))) continue
    for (const { serviceRunId, label, kind, startServiceUs } of best.values()) {
      output.push({ serviceRunId, label, kind, startServiceUs })
      if (output.length >= 100) return output
    }
  }
  return output
}
