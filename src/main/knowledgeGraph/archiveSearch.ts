import type { Database } from 'better-sqlite3'
import type {
  ArchiveContextMatch,
  ArchiveContextFilters
} from '../../shared/serviceArchive/contextMatches'
import { splitBookAndNumbers } from '../../shared/scriptureReference'
import { bookResolver, scriptureReader } from './graphIngestion'
import { eligible, tokens, version } from './graphRepository'

// Treat a citation as one exact term. The same resolver handles display labels,
// common aliases, numbered books and single-chapter shorthand during ingestion.
function queryTerms(db: Database, text: string): string[][] {
  const resolve = bookResolver(db)
  const { bookPart, numbersPart } = splitBookAndNumbers(text.trim())
  const normalized = resolve(bookPart) && numbersPart ? bookPart + ' ' + numbersPart : text
  const parts =
    normalized
      .replace(/(\p{L})(?=\d)/gu, '$1 ')
      .replace(/\b(1st|2nd|3rd)\s+(?=\p{L})/giu, (_, ordinal) => ordinal[0] + ' ')
      .replace(/(\d)\s*\([\p{L}\p{N}-]{2,12}\)\s*$/u, '$1')
      .replace(
        /(\d)\s*([:;,–—-])\s*(?=\d)/g,
        (_, n, separator) => n + separator.replace(/[–—]/g, '-')
      )
      .match(/\d+(?:[:,;-]\d+)+|[\p{L}\p{M}\p{N}]+/gu) ?? []
  if (!parts.length || parts.length > 16) return []
  const terms: string[][] = []
  for (let i = 0; i < parts.length; ) {
    let consumed = false
    for (let count = Math.min(5, parts.length - i); count > 0; count--) {
      const phrase = parts.slice(i, i + count).join(' ')
      if (!/\p{L}/u.test(phrase)) continue
      const book = resolve(phrase)
      if (!book) continue
      const address = parts[i + count]
      if (address && /^\d+(?:[:,;-]\d+)*$/.test(address)) {
        const label = phrase + ' ' + address
        const literal = '=' + tokens(label).join(' ')
        const references = scriptureReader(db)(label, 'query', 0, 176 - terms.length)
        if (!references.length) terms.push([literal])
        for (const ref of references) terms.push(['@' + ref.label, literal])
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
 distinct_terms AS (SELECT DISTINCT node_id,ord FROM terms), matched AS MATERIALIZED (
 SELECT n.id,CASE WHEN n.kind IN ('verse','chapter','book') THEN 'scripture' ELSE n.kind END AS kind,
 n.label,t.ord,count(*) OVER(PARTITION BY n.id) AS coverage
 FROM distinct_terms t JOIN kg_nodes n ON n.id=t.node_id
 JOIN kg_local_scope l USING(workspace_id,campus_id,room_id)
 ), targets AS MATERIALIZED (
 SELECT DISTINCT e.to_id,e.projection_id AS pid
 FROM (SELECT DISTINCT id FROM matched) m
 CROSS JOIN kg_edges e INDEXED BY kg_evidence_times ON e.to_id=m.id AND e.relation='evidence'
 ), evidence AS MATERIALIZED (
 SELECT t.pid,m.* FROM targets t JOIN matched m ON m.id=t.to_id
 ), complete AS (
 SELECT pid FROM evidence GROUP BY pid HAVING count(DISTINCT ord)=?
 ), services AS (
 SELECT p.run_id,p.id,s.started_at,s.trim_start_ms,s.trim_end_ms FROM complete c JOIN kg_projection p ON p.id=c.pid
 JOIN archived_services a ON a.service_run_id=p.run_id
 JOIN service_runs s ON s.id=p.run_id
 WHERE p.version=? AND ${eligible}
 AND (? IS NULL OR trim(s.series)=?) AND (? IS NULL OR trim(s.service_type)=?)
 AND (? IS NULL OR date(s.started_at,'unixepoch')>=?)
 ORDER BY s.started_at DESC,p.run_id LIMIT 100
 ), timed AS MATERIALIZED (
 SELECT s.run_id,s.started_at,s.trim_start_ms,s.trim_end_ms,e.*,
 coalesce((SELECT min(start_service_us) FROM kg_edges WHERE relation='evidence' AND to_id=e.id AND projection_id=e.pid
 AND start_service_us>=coalesce(s.trim_start_ms,0)*1000 AND start_service_us<coalesce(s.trim_end_ms*1000,9223372036854775807)),
 (SELECT min(start_service_us) FROM kg_edges WHERE relation='evidence' AND to_id=e.id AND projection_id=e.pid)) AS us
 FROM services s JOIN evidence e ON s.id=e.pid
 ), ranked AS (
 SELECT *,row_number() OVER(PARTITION BY pid,kind,ord ORDER BY coverage DESC,us IS NULL,
 CASE WHEN us >= coalesce(trim_start_ms,0)*1000 AND (trim_end_ms IS NULL OR us<trim_end_ms*1000) THEN 0 ELSE 1 END,
 us,label,id) AS pos FROM timed
 ), winners AS (
 SELECT DISTINCT pid,id,run_id AS serviceRunId,label,kind,us AS startServiceUs,started_at
 FROM ranked WHERE pos=1
 )
 SELECT serviceRunId,label,kind,startServiceUs,
 (SELECT json_group_array(DISTINCT start_service_us ORDER BY start_service_us)
 FROM kg_edges WHERE relation='evidence' AND to_id=w.id AND projection_id=w.pid
 AND start_service_us>w.startServiceUs) AS later FROM winners w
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
  // A range projected from one displayed item has one playback target.
  const seen = new Set<string>()
  return (rows as (ArchiveContextMatch & { later: string })[])
    .map(({ later, ...row }) =>
      later === '[]' ? row : { ...row, laterServiceUs: JSON.parse(later) as number[] }
    )
    .filter((row) => {
      if (row.kind !== 'scripture' || row.startServiceUs == null) return true
      const key = JSON.stringify([row.serviceRunId, row.startServiceUs, row.laterServiceUs])
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}
