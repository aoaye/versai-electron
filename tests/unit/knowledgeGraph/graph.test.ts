import { createTestDatabase, closeActiveTestDatabase } from '../db/testDatabase'
import { getSqlite } from '../../../src/db/db'
import { archiveService, finalizeArchive } from '../../../src/shared/serviceArchive'
import {
  upsertArchivedService,
  cascadeArchiveSearchIndexesForRun
} from '../../../src/db/repositories/serviceArchiveRepository'
import { projectNext } from '../../../src/main/knowledgeGraph/graphRepository'
import { findContextMatches } from '../../../src/main/knowledgeGraph/archiveSearch'
import {
  setArchiveLiveWorkloadProvider,
  resetArchiveLiveWorkloadProvider
} from '../../../src/main/serviceArchive/liveWorkload'

beforeEach(() => {
  createTestDatabase({ seedCanonical: false })
})
afterEach(() => {
  resetArchiveLiveWorkloadProvider()
  closeActiveTestDatabase()
})
function seed(id: string, series = 'Mercy'): ReturnType<typeof finalizeArchive> {
  const db = getSqlite()
  db.prepare(
    "INSERT INTO service_runs(id,title,started_at,ended_at,start_source,status,created_at,series) VALUES(?, 'Review',1,60,'EXPLICIT','ENDED',1,?)"
  ).run(id, series)
  const archive = finalizeArchive(archiveService({ serviceRunId: id, retentionMode: 'SAVE_LOCAL' }))
  upsertArchivedService(archive)
  db.prepare(
    `INSERT INTO service_events(id,service_run_id,sequence,event_type,data_level,source,start_ms,observed_at,payload_json,created_at) VALUES(?,?,1,'AGENDA_ITEM_DISPLAYED','FACTUAL','OPERATOR',12345,1,?,1)`
  ).run(
    id,
    id,
    JSON.stringify({ payloadVersion: 1, itemId: 'v', itemType: 'scripture', title: 'Romans 8:28' })
  )
  return archive
}
const search = (text: string): ReturnType<typeof findContextMatches> =>
  findContextMatches(getSqlite(), text)
test('indexes original times and scoped verse ancestry, yields during live service', () => {
  seed('a')
  const db = getSqlite()
  setArchiveLiveWorkloadProvider(() => ({
    serviceRunActive: true,
    asrBusy: false,
    presentationBusy: false
  }))
  expect(projectNext(db)).toBe(false)
  resetArchiveLiveWorkloadProvider()
  expect(projectNext(db)).toBe(true)
  expect(projectNext(db)).toBe(false)
  const match = {
    serviceRunId: 'a',
    kind: 'scripture',
    label: 'Romans 8:28',
    startServiceUs: 12345000
  }
  expect(search('Romans 8')).toEqual([match])
  expect(search('Romans')).toEqual([match])
  expect(search('Mercy Romans 8')).toContainEqual(match)
  expect(search('Romans 2')).toEqual([])
  expect(search('Romans 28')).toEqual([])
  expect(search('Romans 28:8')).toEqual([])
  expect(search('Romans 8:8')).toEqual([])
  expect(search('Romans 8:28')).toEqual([match])
  expect(
    db
      .prepare(
        'SELECT f.kind,t.kind FROM kg_edges e JOIN kg_nodes f ON e.from_id=f.id JOIN kg_nodes t ON e.to_id=t.id WHERE relation=?'
      )
      .raw()
      .all('part_of')
  ).toEqual([
    ['verse', 'chapter'],
    ['chapter', 'book']
  ])
  for (const table of ['kg_nodes', 'kg_edges', 'kg_sync_outbox']) {
    const ids = db
      .prepare('SELECT id,workspace_id,campus_id,room_id FROM ' + table)
      .raw()
      .all()
      .flat()
    expect(ids.length).toBeGreaterThan(0)
    for (const id of ids) expect(id).toMatch(/^[a-f0-9-]{36}$/)
  }
  db.exec("UPDATE kg_local_scope SET room_id='other'")
  expect(search('Mercy')).toEqual([])
})
test('invalidates edits immediately, retains shared ancestry until last deletion and purges the outbox', () => {
  const db = getSqlite()
  seed('a')
  seed('b')
  projectNext(db)
  projectNext(db)
  db.exec("UPDATE service_runs SET series='Renewal' WHERE id='a'")
  expect(search('Mercy').map((x) => x.serviceRunId)).toEqual(['b'])
  expect(projectNext(db)).toBe(true)
  expect(search('renew')[0]?.serviceRunId).toBe('a')
  cascadeArchiveSearchIndexesForRun('a')
  expect(search('Romans')).toHaveLength(1)
  db.exec("DELETE FROM service_runs WHERE id='b'")
  for (const table of ['kg_nodes', 'kg_edges', 'kg_tokens', 'kg_sync_outbox', 'kg_projection'])
    expect(
      db
        .prepare('SELECT count(*) FROM ' + table)
        .pluck()
        .get()
    ).toBe(0)
  expect(db.pragma('foreign_key_check')).toEqual([])
})
test('withdrawn indexing, private retention and malformed permission flags fail closed', () => {
  const db = getSqlite()
  const archive = seed('private')
  projectNext(db)
  upsertArchivedService({ ...archive, visibility: { ...archive.visibility, mayIndex: false } })
  expect(search('Mercy')).toEqual([])
  projectNext(db)
  expect(search('Mercy')).toEqual([])
  db.exec("UPDATE archived_services SET visibility_json='not JSON'")
  projectNext(db)
  expect(search('Mercy')).toEqual([])
  upsertArchivedService(archive)
  db.exec("UPDATE archived_services SET retention_json='{}'")
  projectNext(db)
  expect(search('Mercy')).toEqual([])
})
test('indexed traversal on 250 archived services stays under 15 ms median', () => {
  const db = getSqlite()
  db.transaction(() => {
    for (let i = 0; i < 250; i++) seed('run' + i, 'Series ' + i)
    while (projectNext(db)) {
      /* drain */
    }
  })()
  const durations = Array.from({ length: 31 }, () => {
    const start = performance.now()
    const hits = search('Series 123 Romans 8')
    const elapsed = performance.now() - start
    expect(hits.map((x) => x.serviceRunId)).toEqual(['run123', 'run123'])
    return elapsed
  }).sort((a, b) => a - b)
  console.info('Graph lookup median ms', durations[15])
  expect(durations[15]).toBeLessThan(15)
})

test('resolves displayed aliases, punctuation and single chapter shorthand without mixing numbered books', () => {
  createTestDatabase()
  const db = getSqlite()
  for (const title of ['Psalm 23', '1 John 3:16', 'Jude 5', 'Jn 3:1']) {
    seed(title)
    db.prepare(
      "UPDATE service_events SET payload_json=json_set(payload_json,'$.title',?) WHERE id=?"
    ).run(title, title)
    projectNext(db)
  }
  for (const title of ['Psalm 23', '1 John 3:16', 'Jude 5', 'Jn 3:1']) {
    expect(search('Mercy ' + title + '.').map((x) => x.serviceRunId)).toEqual([title, title])
  }
  expect(search('John 3:16.')).toEqual([])
  expect(search('1 John').map((x) => x.serviceRunId)).toEqual(['1 John 3:16'])
  expect(search('John').map((x) => x.serviceRunId)).toEqual(['Jn 3:1'])
})
test('intersects before applying limits even with thousands of other scripture events', () => {
  const db = getSqlite()
  db.transaction(() => {
    for (let i = 0; i < 250; i++) seed('run' + i, 'Series ' + i)
    db.exec(
      `UPDATE service_events SET payload_json=json_set(payload_json,'$.title','Romans 8:1-20')`
    )
    seed('z')
    while (projectNext(db)) {
      /* drain */
    }
  })()
  expect(search('Series 22 Romans 8').map((x) => x.serviceRunId)).toEqual(['run22', 'run22'])
  expect(search('Romans 8:28.').map((x) => x.serviceRunId)).toEqual(['z'])
  expect(search('Romans 28,')).toEqual([])
  expect(
    findContextMatches(db, 'Romans 8', { series: 'Series 22' }).map((x) => x.serviceRunId)
  ).toEqual(['run22'])
})

test('supports scripture ranges and titles that look like references', () => {
  const db = getSqlite()
  seed('a', 'Romans 8')
  seed('b')
  db.exec(`UPDATE service_events SET payload_json=json_set(payload_json,'$.title','John 3:16–18') WHERE id='a';
 UPDATE service_events SET payload_json=json_set(payload_json,'$.itemType','song','$.title','Psalm 23 (I Am Not Alone)') WHERE id='b'`)
  projectNext(db)
  projectNext(db)
  expect(search('John 3:16–18').map((x) => x.label)).toEqual(['John 3:16'])
  expect(search('John 3:16-19')).toEqual([])
  expect(search('Romans 8 John 3').map((x) => x.kind)).toEqual(['series', 'scripture'])
  expect(search('Psalm 23 (I Am Not Alone)').map((x) => x.kind)).toEqual(['song'])
  expect(search('Psalm 23').map((x) => x.kind)).toEqual(['song'])
})

test('round-trips compound displayed titles to one jump per original time', () => {
  createTestDatabase()
  const db = getSqlite()
  for (const title of [
    'Jn 3:36-4:2',
    'John 3:16,18',
    'Song of Solomon 2:1,3; 3:2',
    '1 John 1:9–10 (NIV)',
    'John3:14',
    '1st John 2:2'
  ]) {
    seed(title)
    db.prepare(
      "UPDATE service_events SET payload_json=json_set(payload_json,'$.title',?) WHERE id=?"
    ).run(title, title)
    projectNext(db)
    expect(search(title).map((x) => x.serviceRunId)).toEqual([title])
  }
})

test('prefers playable repeats as trim changes without rebuilding', () => {
  const db = getSqlite()
  seed('trim')
  db.exec(`INSERT INTO service_events(id,service_run_id,sequence,event_type,data_level,source,start_ms,observed_at,payload_json,created_at)
 SELECT 'repeat',service_run_id,2,event_type,data_level,source,15000,observed_at,payload_json,created_at FROM service_events WHERE id='trim'`)
  projectNext(db)
  expect(search('Romans')[0]?.startServiceUs).toBe(12345000)
  db.exec('UPDATE service_runs SET trim_start_ms=15000,trim_end_ms=45000')
  expect(search('Romans')[0]?.startServiceUs).toBe(15000000)
  db.exec('UPDATE service_runs SET trim_start_ms=0,trim_end_ms=12345')
  expect(search('Romans')[0]?.startServiceUs).toBe(12345000)
  expect(projectNext(db)).toBe(false)
})

test('prefers a single full name and retrieves repeats across 25,000 turns', () => {
  const db = getSqlite()
  db.transaction(() => {
    for (let i = 0; i < 250; i++) seed('run' + i)
    while (projectNext(db)) {
      /* drain */
    }
    db.exec(`WITH names(id,label) AS (VALUES ('a','John Doe'),('b','Eve Smith'),('c','John Smith'))
    INSERT INTO kg_nodes SELECT id,workspace_id,campus_id,room_id,'speaker',id,label FROM names CROSS JOIN kg_local_scope;
    INSERT INTO kg_tokens VALUES ('john','a'),('doe','a'),('eve','b'),('smith','b'),('john','c'),('smith','c');
    WITH RECURSIVE turns(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM turns WHERE n<100)
    INSERT INTO kg_edges SELECT p.id||n,p.workspace_id,p.campus_id,p.room_id,p.id,r.id,
      CASE n WHEN 1 THEN 'a' WHEN 2 THEN 'b' ELSE 'c' END,'evidence',p.id||n,n*10000000
      FROM kg_projection p JOIN kg_nodes r ON r.kind='service' AND r.entity_key=p.run_id CROSS JOIN turns`)
  })()
  const durations = Array.from({ length: 31 }, () => {
    const start = performance.now()
    const hits = search('John Smith')
    const elapsed = performance.now() - start
    expect(hits).toHaveLength(100)
    expect(hits[0]).toMatchObject({ label: 'John Smith', startServiceUs: 30000000 })
    expect(hits[0]?.laterServiceUs).toHaveLength(97)
    return elapsed
  }).sort((a, b) => a - b)
  process.stderr.write('Linked speaker median ms ' + durations[15] + '\n')
  expect(durations[15]).toBeLessThan(15)
})

test.each(['Faith101', 'U2', 'Psalm23'])('finds alphanumeric song %s', (title) => {
  const db = getSqlite()
  seed('song')
  db.prepare(
    "UPDATE service_events SET payload_json=json_set(payload_json,'$.itemType','song','$.title',?)"
  ).run(title)
  projectNext(db)
  expect(search(title).map((row) => row.label)).toEqual([title])
})
