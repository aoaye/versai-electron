CREATE TABLE kg_local_scope (singleton INTEGER PRIMARY KEY CHECK(singleton=1), workspace_id TEXT NOT NULL, campus_id TEXT NOT NULL, room_id TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE kg_pending (run_id TEXT PRIMARY KEY REFERENCES archived_services(service_run_id) ON DELETE CASCADE);
--> statement-breakpoint
INSERT INTO kg_pending SELECT service_run_id FROM archived_services;
--> statement-breakpoint
CREATE TABLE kg_projection (run_id TEXT PRIMARY KEY REFERENCES archived_services(service_run_id) ON DELETE CASCADE, id TEXT NOT NULL UNIQUE, workspace_id TEXT NOT NULL, campus_id TEXT NOT NULL, room_id TEXT NOT NULL, version INTEGER NOT NULL, UNIQUE(workspace_id,campus_id,room_id,id));
--> statement-breakpoint
CREATE TABLE kg_nodes (
 id TEXT PRIMARY KEY NOT NULL, workspace_id TEXT NOT NULL, campus_id TEXT NOT NULL, room_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('service','series','speaker','verse','chapter','book','theme','song')),
 entity_key TEXT NOT NULL, label TEXT NOT NULL,
 UNIQUE(workspace_id,campus_id,room_id,kind,entity_key), UNIQUE(workspace_id,campus_id,room_id,id)
);
--> statement-breakpoint
CREATE TABLE kg_edges (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, campus_id TEXT NOT NULL, room_id TEXT NOT NULL, projection_id TEXT NOT NULL,
 from_id TEXT NOT NULL, to_id TEXT NOT NULL,
 relation TEXT NOT NULL CHECK(relation IN ('evidence','part_of')),
 source_id TEXT NOT NULL, start_service_us INTEGER CHECK(start_service_us >= 0),
 FOREIGN KEY (workspace_id,campus_id,room_id,projection_id) REFERENCES kg_projection(workspace_id,campus_id,room_id,id) ON DELETE CASCADE,
 FOREIGN KEY (workspace_id,campus_id,room_id,from_id) REFERENCES kg_nodes(workspace_id,campus_id,room_id,id),
 FOREIGN KEY (workspace_id,campus_id,room_id,to_id) REFERENCES kg_nodes(workspace_id,campus_id,room_id,id)
);
--> statement-breakpoint
CREATE INDEX kg_edges_from_id ON kg_edges(from_id,workspace_id,campus_id,room_id);
--> statement-breakpoint
CREATE INDEX kg_edges_to_id ON kg_edges(to_id,workspace_id,campus_id,room_id);
--> statement-breakpoint
CREATE INDEX kg_edges_projection_id ON kg_edges(projection_id,workspace_id,campus_id,room_id);
--> statement-breakpoint
CREATE INDEX kg_evidence_times ON kg_edges(to_id,projection_id,start_service_us) WHERE relation='evidence';
--> statement-breakpoint
CREATE TABLE kg_sync_outbox (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, campus_id TEXT NOT NULL, room_id TEXT NOT NULL, projection_id TEXT NOT NULL UNIQUE,
 FOREIGN KEY (workspace_id,campus_id,room_id,projection_id) REFERENCES kg_projection(workspace_id,campus_id,room_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE kg_tokens (
 token TEXT NOT NULL COLLATE NOCASE,
 node_id TEXT NOT NULL REFERENCES kg_nodes(id) ON DELETE CASCADE,
 PRIMARY KEY (token,node_id)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX kg_token_node ON kg_tokens(node_id);
--> statement-breakpoint
CREATE TRIGGER kg_prune AFTER DELETE ON kg_edges BEGIN
 DELETE FROM kg_nodes WHERE id IN (OLD.from_id, OLD.to_id)
 AND NOT EXISTS (SELECT 1 FROM kg_edges WHERE from_id=kg_nodes.id)
 AND NOT EXISTS (SELECT 1 FROM kg_edges WHERE to_id=kg_nodes.id);
END;
--> statement-breakpoint
CREATE TRIGGER kg_invalidate AFTER INSERT ON kg_pending BEGIN
 DELETE FROM kg_projection WHERE run_id=NEW.run_id;
END;
--> statement-breakpoint
CREATE TRIGGER kg_archived_services_insert AFTER INSERT ON archived_services
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_archived_services_update AFTER UPDATE ON archived_services
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_service_runs_update AFTER UPDATE OF series,status,ended_at ON service_runs
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (NEW.id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_service_events_insert AFTER INSERT ON service_events
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_service_events_update AFTER UPDATE ON service_events
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) OR service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_service_events_delete AFTER DELETE ON service_events
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_service_participants_insert AFTER INSERT ON service_participants
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_service_participants_update AFTER UPDATE ON service_participants
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) OR service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_service_participants_delete AFTER DELETE ON service_participants
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_persons_update AFTER UPDATE ON persons
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (SELECT service_run_id FROM service_participants WHERE person_id=NEW.id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_speaker_turns_insert AFTER INSERT ON speaker_turns
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_speaker_turns_update AFTER UPDATE ON speaker_turns
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) OR service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_speaker_turns_delete AFTER DELETE ON speaker_turns
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_speaker_assignments_insert AFTER INSERT ON speaker_assignments
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_speaker_assignments_update AFTER UPDATE ON speaker_assignments
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) OR service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_speaker_assignments_delete AFTER DELETE ON speaker_assignments
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_diarization_runs_insert AFTER INSERT ON diarization_runs
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_diarization_runs_update AFTER UPDATE ON diarization_runs
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) OR service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_diarization_runs_delete AFTER DELETE ON diarization_runs
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_speaker_clusters_insert AFTER INSERT ON speaker_clusters
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (SELECT service_run_id FROM diarization_runs WHERE id=NEW.diarization_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_speaker_clusters_update AFTER UPDATE ON speaker_clusters
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (SELECT service_run_id FROM diarization_runs WHERE id=OLD.diarization_run_id) OR service_run_id IN (SELECT service_run_id FROM diarization_runs WHERE id=NEW.diarization_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_speaker_clusters_delete AFTER DELETE ON speaker_clusters
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (SELECT service_run_id FROM diarization_runs WHERE id=OLD.diarization_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_topic_detection_versions_insert AFTER INSERT ON topic_detection_versions
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_topic_detection_versions_update AFTER UPDATE ON topic_detection_versions
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) OR service_run_id IN (NEW.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_topic_detection_versions_delete AFTER DELETE ON topic_detection_versions
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (OLD.service_run_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_topic_occurrences_insert AFTER INSERT ON topic_occurrences
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (SELECT service_run_id FROM topic_detection_versions WHERE id=NEW.version_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_topic_occurrences_update AFTER UPDATE ON topic_occurrences
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (SELECT service_run_id FROM topic_detection_versions WHERE id=OLD.version_id) OR service_run_id IN (SELECT service_run_id FROM topic_detection_versions WHERE id=NEW.version_id) ON CONFLICT(run_id) DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER kg_topic_occurrences_delete AFTER DELETE ON topic_occurrences
BEGIN
 INSERT INTO kg_pending(run_id) SELECT service_run_id FROM archived_services
 WHERE service_run_id IN (SELECT service_run_id FROM topic_detection_versions WHERE id=OLD.version_id) ON CONFLICT(run_id) DO NOTHING;
END;
