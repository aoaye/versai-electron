import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { getSqlite } from '../../db/db'
import { shouldYieldArchiveIngest } from '../serviceArchive/liveWorkload'
import { readContextEvidence } from './graphIngestion'
import {
  projectLearnedPatternsForRun,
  purgeLearnedPatternEvidenceForRun
} from './learnedPatternsRepository'

export const version = 1
export const eligible = `a.lifecycle_state IN ('DRAFT','FINALIZED','REOPENED') AND a.tombstone_json IS NULL
 AND s.status='ENDED' AND s.ended_at IS NOT NULL
 AND CASE WHEN json_valid(a.visibility_json) AND json_valid(a.retention_json) THEN
 json_type(a.visibility_json,'$.mayIndex')='true' AND json_type(a.visibility_json,'$.mayListLocally')='true'
 AND json_extract(a.retention_json,'$.transcriptRetentionMode')='SAVE_LOCAL'
 AND json_type(a.retention_json,'$.allowsDurableArchive')='true'
 AND json_type(a.retention_json,'$.purgeOnSessionEnd')='false' ELSE 0 END`

export function tokens(text: string): string[] {
  return [
    ...new Set(
      text
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .replace(/(\p{L})(?=\d)/gu, '$1 ')
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) ?? []
    )
  ]
}

type Scope = [string, string, string]
function localScope(db: Database): Scope {
  const get = db
    .prepare('SELECT workspace_id,campus_id,room_id FROM kg_local_scope WHERE singleton=1')
    .raw()
  const existing = get.get() as Scope | undefined
  if (existing) return existing
  const scope: Scope = [randomUUID(), randomUUID(), randomUUID()]
  db.prepare('INSERT INTO kg_local_scope VALUES(1,?,?,?)').run(...scope)
  return scope
}

// Invalidation triggers run in the source write transaction. There is never a
// partially rebuilt graph visible, even after restart or a failed extraction.
function project(db: Database, runId: string): void {
  db.prepare('DELETE FROM kg_pending WHERE run_id=?').run(runId)
  const run = db
    .prepare(
      `SELECT s.series, s.title, s.started_at FROM archived_services a JOIN service_runs s ON s.id=a.service_run_id WHERE s.id=? AND ${eligible}`
    )
    .get(runId) as
    { series: string | null; title: string | null; started_at: number | null } | undefined
  if (!run) {
    purgeLearnedPatternEvidenceForRun(runId, Date.now(), db)
    return
  }
  const evidence = readContextEvidence(db, runId)
  if (!run.series?.trim() && !evidence.length) {
    purgeLearnedPatternEvidenceForRun(runId, Date.now(), db)
    return
  }
  projectLearnedPatternsForRun(db, runId, {
    title: run.title ?? runId,
    series: run.series,
    observedAtMs: run.started_at ? run.started_at * 1000 : Date.now(),
    evidence
  })
  const scope = localScope(db)
  const projection = randomUUID()
  db.prepare('INSERT INTO kg_projection VALUES(?,?,?,?,?,?)').run(
    runId,
    projection,
    ...scope,
    version
  )
  const lookup = db
    .prepare(
      'SELECT id FROM kg_nodes WHERE workspace_id=? AND campus_id=? AND room_id=? AND kind=? AND entity_key=?'
    )
    .pluck()
  const add = db.prepare('INSERT INTO kg_nodes VALUES(?,?,?,?,?,?,?)')
  const token = db.prepare('INSERT OR IGNORE INTO kg_tokens VALUES(?,?)')
  const connect = db.prepare('INSERT INTO kg_edges VALUES(?,?,?,?,?,?,?,?,?,?)')
  function node(kind: string, key: string, label: string): string {
    const prior = lookup.get(...scope, kind, key)
    if (typeof prior === 'string') return prior
    const id = randomUUID()
    add.run(id, ...scope, kind, key, label)
    if (['book', 'chapter', 'verse'].includes(kind)) {
      for (const name of new Set([label, label.split(':')[0]!, label.replace(/ \d+(:\d+)?$/, '')]))
        token.run('@' + name, id)
    } else if (kind !== 'service') for (const word of tokens(label)) token.run(word, id)
    return id
  }
  const root = node('service', runId, '')
  const links = new Set<string>()
  function edge(from: string, to: string, source: string, us: number | null): void {
    const key = JSON.stringify([from, to, source])
    if (links.has(key)) return
    links.add(key)
    connect.run(
      randomUUID(),
      ...scope,
      projection,
      from,
      to,
      from === root ? 'evidence' : 'part_of',
      source,
      us
    )
  }
  const series = run.series?.trim()
  if (series) edge(root, node('series', series.toLowerCase(), series), runId, null)
  for (const e of evidence) {
    const kind =
      e.kind === 'scripture' ? (e.chapter ? 'verse' : e.book ? 'chapter' : 'book') : e.kind
    const target = node(kind, e.key, e.label)
    edge(root, target, e.sourceId, e.startServiceUs)
    if (e.book) {
      const chapter = e.chapter ? node('chapter', e.chapter, e.chapter) : target
      if (e.chapter) edge(target, chapter, e.sourceId, e.startServiceUs)
      edge(chapter, node('book', e.book, e.book), e.sourceId, e.startServiceUs)
    }
  }
  db.prepare('INSERT INTO kg_sync_outbox VALUES(?,?,?,?,?)').run(randomUUID(), ...scope, projection)
}

export function projectNext(db: Database): boolean {
  if (shouldYieldArchiveIngest()) return false
  const id = db.prepare('SELECT run_id FROM kg_pending ORDER BY rowid LIMIT 1').pluck().get()
  if (typeof id !== 'string') return false
  db.transaction(() => project(db, id))()
  return true
}

export function startProjection(): () => void {
  let timer: ReturnType<typeof setTimeout>
  function tick(): void {
    let busy = false
    try {
      busy = projectNext(getSqlite())
    } catch (error) {
      console.warn(
        '[archive] Context indexing paused',
        error instanceof Error ? error.name : 'unknown'
      )
    }
    timer = setTimeout(tick, busy ? 40 : 2000)
    timer.unref()
  }
  timer = setTimeout(tick, 1000)
  timer.unref()
  return () => clearTimeout(timer)
}
