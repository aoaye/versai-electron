import type { Database } from 'better-sqlite3'
import type {
  ArchiveContextMatch,
  ArchiveContextFilters
} from '../../shared/serviceArchive/contextMatches'
import { parseReference } from '../../shared/scriptureReference'
import { bookResolver } from './graphIngestion'
import { eligible, tokens, version } from './graphRepository'

// Treat a citation as one exact term. The same resolver handles display labels,
// common aliases, numbered books and single-chapter shorthand during ingestion.
function queryTerms(db: Database, text: string): string[][] {
  const parts =
    text
      .replace(/\s*:\s*/g, ':')
      .replace(/\s*[–—-]\s*/g, '-')
      .match(/\d+:\d+(?:-\d+)?|[\p{L}\p{M}\p{N}]+/gu) ?? []
  if (!parts.length || parts.length > 16) return []
  const resolve = bookResolver(db)
  const terms: string[][] = []
  for (let i = 0; i < parts.length; ) {
    let consumed = false
    for (let count = Math.min(5, parts.length - i); count > 0; count--) {
      const phrase = parts.slice(i, i + count).join(' ')
      if (!/\p{L}/u.test(phrase)) continue
      const book = resolve(phrase)
      if (!book) continue
      const address = parts[i + count]
      if (address && /^\d+(:\d+(-\d+)?)?$/.test(address)) {
        const seg = parseReference(book.bookName + ' ' + address, resolve)?.[0]
        if (!seg) return []
        const literal = tokens(phrase + ' ' + address).join(' ')
        const marker = '@' + book.bookName + ' ' + seg.chapter
        if (seg.start != null && seg.end != null && seg.end !== seg.start) {
          if (
            !Number.isSafeInteger(seg.start) ||
            !Number.isSafeInteger(seg.end) ||
            seg.end > 176 ||
            terms.length + seg.end - seg.start >= 176
          )
            return []
          for (let verse = seg.start; verse <= seg.end; verse++)
            terms.push([marker + ':' + verse, '=' + literal])
        } else terms.push([marker + (seg.start == null ? '' : ':' + seg.start), '=' + literal])
        i++
      } else {
        // A name can refer to a book or a person. Keep both meanings for an
        // unqualified single word but never conflate John with a numbered epistle.
        terms.push(['@' + book.bookName, '=' + tokens(phrase).join(' ')])
      }
      i += count
      consumed = true
      break
    }
    if (!consumed) {
      for (const token of tokens(parts[i]!)) terms.push([token])
      i++
    }
  }
  return terms
}

export function findContextMatches(
  db: Database,
  text: string,
  filters: ArchiveContextFilters = {}
): ArchiveContextMatch[] {
  const words = queryTerms(db, text)
  if (!words.length || words.length > 176) return []
  const args: string[] = []
  const arms = words.flatMap((alternatives, i) =>
    alternatives.map((word) => {
      if (word.startsWith('=')) {
        const literals = word.slice(1).split(' ')
        args.push(...literals)
        return `SELECT node_id,${i} AS ord FROM kg_tokens WHERE token IN (${literals.map(() => '?').join(',')}) GROUP BY node_id HAVING count(*)=${literals.length}`
      }
      const prefix =
        i === words.length - 1 && word.length >= 3 && !word.startsWith('@') && !/^\d+$/.test(word)
      args.push(prefix ? word + '%' : word)
      return `SELECT node_id,${i} AS ord FROM kg_tokens WHERE token ${prefix ? 'LIKE' : '='} ?`
    })
  )
  // Intersect at service level before limiting results. Even a very common
  // chapter must not evict an older service matching a specific second term.
  const rows = db
    .prepare(
      `WITH terms AS (${arms.join(' UNION ALL ')}),
 matched AS MATERIALIZED (
 SELECT n.id,CASE WHEN n.kind IN ('verse','chapter','book') THEN 'scripture' ELSE n.kind END AS kind,
 n.label,t.ord
 FROM terms t JOIN kg_nodes n ON n.id=t.node_id
 JOIN kg_local_scope l USING(workspace_id,campus_id,room_id)
 ), evidence AS MATERIALIZED (
 SELECT e.projection_id AS pid,m.label,m.kind,m.ord,e.start_service_us AS us
 FROM matched m JOIN kg_edges e ON e.to_id=m.id AND e.relation='evidence'
 ), complete AS (
 SELECT pid FROM evidence GROUP BY pid HAVING count(DISTINCT ord)=?
 ), services AS (
 SELECT p.run_id,p.id,s.started_at FROM complete c JOIN kg_projection p ON p.id=c.pid
 JOIN archived_services a ON a.service_run_id=p.run_id
 JOIN service_runs s ON s.id=p.run_id
 WHERE p.version=? AND ${eligible}
 AND (? IS NULL OR trim(s.series)=?) AND (? IS NULL OR trim(s.service_type)=?)
 AND (? IS NULL OR date(s.started_at,'unixepoch')>=?)
 ORDER BY s.started_at DESC,p.run_id LIMIT 100
 ), ranked AS (
 SELECT s.run_id AS serviceRunId,e.label,e.kind,e.us AS startServiceUs,s.started_at,
 row_number() OVER(PARTITION BY s.id,e.kind,e.ord ORDER BY e.us IS NULL,e.us,e.label) AS pos
 FROM services s JOIN evidence e ON s.id=e.pid
 )
 SELECT DISTINCT serviceRunId,label,kind,startServiceUs FROM ranked WHERE pos=1
 ORDER BY started_at DESC,serviceRunId,startServiceUs,label`
    )
    .all(
      ...args,
      words.length,
      version,
      ...[filters.series, filters.serviceType, filters.dateFrom].flatMap((v) => [
        v || null,
        v || null
      ])
    )
  return rows as ArchiveContextMatch[]
}
