import type { Database } from 'better-sqlite3'
import { readContextEvidence } from '../../../src/main/knowledgeGraph/graphIngestion'
import {
  closeActiveTestDatabase,
  createTestDatabase,
  getActiveTestSqlite
} from '../db/testDatabase'

let db: Database
beforeAll(() => {
  createTestDatabase()
  db = getActiveTestSqlite()!
  db.exec(`INSERT INTO service_runs(id,title,started_at,ended_at,start_source,status,created_at)
    VALUES ('run','Service',1,5,'EXPLICIT','ENDED',1),('other','Other',1,5,'EXPLICIT','ENDED',1)`)
})
beforeEach(() => {
  db.exec('BEGIN')
})
afterEach(() => {
  db.exec('ROLLBACK')
})
afterAll(closeActiveTestDatabase)

function event(
  seq: number,
  title: string,
  type = 'scripture',
  eventType = 'AGENDA_ITEM_DISPLAYED',
  level = 'FACTUAL'
): void {
  db.prepare(
    `INSERT INTO service_events(id,service_run_id,sequence,event_type,data_level,source,start_ms,observed_at,payload_json,created_at)
    VALUES (?,'run',?,?,?,'SYSTEM',125,1,?,1)`
  ).run(
    'e' + seq,
    seq,
    eventType,
    level,
    JSON.stringify({
      payloadVersion: 1,
      itemType: type,
      itemId: 'a',
      title,
      textPreview: 'private lyric line'
    })
  )
}

test('canonicalizes translated display labels, verse ranges, whole chapters and cross-chapter references', () => {
  event(1, '1 John 1:9–10 (NIV)')
  event(2, 'Psalm 23')
  event(3, 'Jn 3:36-4:2')
  event(4, 'Song of Solomon 2:1,3; 3:2')
  const rows = readContextEvidence(db, 'run')
  expect(rows.map((r) => r.label)).toEqual([
    '1 John 1:9',
    '1 John 1:10',
    'Psalms 23',
    'John 3:36',
    'John 4:1',
    'John 4:2',
    'Song of Solomon 2:1',
    'Song of Solomon 2:3',
    'Song of Solomon 3:2'
  ])
  expect(rows[0]).toMatchObject({
    kind: 'scripture',
    book: '1 John',
    chapter: '1 John 1',
    sourceId: 'e1',
    startServiceUs: 125000
  })
  expect(rows[2]?.chapter).toBeUndefined()
  expect(rows[4]?.chapter).toBe('John 4')
  expect(readContextEvidence(db, 'other')).toEqual([])
})

test('drops malformed, superseded and inferred displays and never indexes slide text or lyric lines', () => {
  event(1, 'John 3:16')
  event(2, 'John 3:12-99999999999999999')
  event(3, 'John 3:37')
  event(4, 'John 3:12', 'scripture', 'AGENDA_ITEM_DISPLAYED', 'INTERPRETED')
  event(5, 'arbitrary prose')
  event(6, 'private lyric line', 'song', 'SLIDE_DISPLAYED')
  event(7, 'Hymn', 'song')
  event(8, 'Hymn', 'song', 'SONG_STARTED')
  event(9, 'John 3:14')
  db.exec(`UPDATE service_events SET supersedes_event_id='e1' WHERE id='e7';
    UPDATE service_events SET payload_json='{' WHERE id='e9'`)
  expect(readContextEvidence(db, 'run')).toEqual([
    { kind: 'song', key: 'hymn', label: 'Hymn', sourceId: 'e7', startServiceUs: 125000 }
  ])
})

test('uses current taxonomy labels without topic evidence, unknown classifications or obsolete versions', () => {
  db.exec(`INSERT INTO topic_detection_versions(id,service_run_id,version,feature_id,task_id,config_version,status,created_at)
    VALUES ('old','run',1,'f','t','v','SUPERSEDED',1),('current','run',2,'f','t','v','CURRENT',2);
    INSERT INTO topic_occurrences(id,version_id,sequence,taxonomy_id,start_service_us,end_service_us,confidence,evidence_json,related_ids_json,config_version)
    VALUES ('1','old',1,'sermon:faith',1,2,1,'{}','[]','v'),
    ('2','current',1,'sermon:grace',5,9,1,'private transcript','[]','v'),
    ('3','current',2,'UNCLASSIFIED',10,11,1,'{}','[]','v'),
    ('4','current',3,'unknown',11,12,1,'{}','[]','v')`)
  expect(readContextEvidence(db, 'run')).toEqual([
    { kind: 'theme', key: 'sermon:grace', label: 'Grace', sourceId: '2', startServiceUs: 5 }
  ])
})

test('resolves reviewed turns after corrections, suppressing anonymous overrides and stale evidence', () => {
  db.exec(`INSERT INTO diarization_runs(id,service_run_id,recording_id,version,status,version_status,profile_id,feature_id,task_id,config_version,source_hashes_json,started_at,ended_at,created_at)
    VALUES ('d','run','rec',1,'COMPLETE','CURRENT','p','f','t','v','{}',1,5,1);
    INSERT INTO speaker_clusters(id,diarization_run_id,label,created_at) VALUES ('c','d','speaker_1',1);
    INSERT INTO speaker_turns(id,diarization_run_id,service_run_id,recording_id,speaker_cluster_id,source,stale,transcript_segment_ids_json,start_service_us,created_at)
    VALUES ('t1','d','run','rec','c','auto',0,'[]',30,1),
    ('t2','d','run','rec','c','auto',0,'[]',20,1),
    ('t3','d','run','rec','c','auto',1,'[]',10,1),
    ('t4','d','run','rec','c','auto',0,'[]',40,1),
    ('t5','d','run','rec','c','auto',0,'[]',NULL,1);
    INSERT INTO persons(id,display_name,created_at,updated_at) VALUES ('p','Ada',1,1),('q','Eve',1,1);
    INSERT INTO service_participants(id,service_run_id,kind,person_id,display_label,created_at,updated_at,review_only)
    VALUES ('a','run','PERSON_LINKED','p','Guest',1,1,1),('b','run','PERSON_LINKED','q','Eve',1,1,0),('u','run','ANONYMOUS',NULL,'Guest',1,1,1);
    INSERT INTO speaker_assignments(id,service_run_id,diarization_run_id,service_participant_id,scope,speaker_cluster_id,speaker_turn_id,source,supersedes_assignment_id,created_at)
    VALUES ('first','run','d','b','CLUSTER','c',NULL,'reviewer',NULL,1),
    ('next','run','d','a','CLUSTER','c',NULL,'reviewer','first',2),
    ('override','run','d','u','TURN',NULL,'t2','reviewer',NULL,3)`)
  expect(readContextEvidence(db, 'run')).toEqual([
    { kind: 'speaker', key: 'p', label: 'Ada', sourceId: 't1', startServiceUs: 30 },
    { kind: 'speaker', key: 'p', label: 'Ada', sourceId: 't4', startServiceUs: 40 },
    { kind: 'speaker', key: 'p', label: 'Ada', sourceId: 't5', startServiceUs: null }
  ])
  db.exec("UPDATE persons SET status='TOMBSTONED' WHERE id='p'")
  expect(readContextEvidence(db, 'run')).toEqual([])
  db.exec(
    "UPDATE persons SET status='ACTIVE'; UPDATE diarization_runs SET version_status='SUPERSEDED'"
  )
  expect(readContextEvidence(db, 'run')).toEqual([])
})
