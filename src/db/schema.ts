import {
  sqliteTable,
  text,
  integer,
  real,
  blob,
  primaryKey,
  index,
  uniqueIndex,
  type AnySQLiteColumn
} from 'drizzle-orm/sqlite-core'

// 1. Songs Table
export const songs = sqliteTable('songs', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  artist: text('artist'),
  composer: text('composer'),
  lyrics: text('lyrics'),
  verseArrangement: text('verse_arrangement'), // Example: V1 C V2 C B C — latest projection
  /** Tip pointer for follow_latest / dual-write (VRS-172). Nullable until first version exists. */
  latestVersionId: text('latest_version_id'),
  isFavorite: integer('is_favorite', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
})

// 2. Tags Table
export const tags = sqliteTable('tags', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
})

// 3. Song Tags (Many-to-Many Join Table)
export const songTags = sqliteTable(
  'song_tags',
  {
    songId: text('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' })
  },
  (t) => ({
    pk: primaryKey({ columns: [t.songId, t.tagId] })
  })
)

// 6. Slides Table (Standalone presentation slides)
export const slides = sqliteTable('slides', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull().default('General'),
  content: text('content'),
  isFavorite: integer('is_favorite', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
})

// 7. Media Folders Table
export const mediaFolders = sqliteTable('media_folders', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  parentId: text('parent_id'),
  mediaType: text('media_type').notNull(), // 'image' | 'video' | 'audio' | 'background'
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
})

// 8. Media Table (Media file references)
export const media = sqliteTable('media', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  filePath: text('file_path').notNull(),
  mediaType: text('media_type').notNull(), // 'image' | 'video' | 'audio' | 'background'
  folderId: text('folder_id').references(() => mediaFolders.id, { onDelete: 'set null' }),
  // FFmpeg-extracted metadata (nullable — populated after import processing)
  thumbnailPath: text('thumbnail_path'), // path to extracted PNG frame (video/background only)
  duration: integer('duration'), // duration in seconds (null for images)
  width: integer('width'), // pixel width
  height: integer('height'), // pixel height
  loop: integer('loop').default(1), // boolean flag (1 = loop, 0 = play once)
  preload: text('preload').default('auto'), // HTML5 preload option ('auto' | 'metadata' | 'none')
  isFavorite: integer('is_favorite', { mode: 'boolean' }).notNull().default(false),
  /** Serialized AudioTopology JSON (VRS-180); null when no audio or not yet probed. */
  audioTopologyJson: text('audio_topology_json'),
  /** Content identity for topology invalidation on reprocess/relink (VRS-180). */
  contentFingerprint: text('content_fingerprint'),
  /** Last actionable audio probe error (VRS-180); null when probe succeeded or N/A. */
  audioProbeError: text('audio_probe_error'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
})

// App/feature key-value settings (e.g. verse-text derivation progress). Not electron-store UI settings.
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull()
})

// 9. Recent Items Table (Quick access log)
export const recentItems = sqliteTable('recent_items', {
  id: text('id').primaryKey(),
  itemType: text('item_type').notNull(), // 'service' | 'song' | 'slide' | 'media'
  itemId: text('item_id').notNull(),
  openedAt: integer('opened_at', { mode: 'timestamp' }).notNull()
})
// 10. Bible Translations Table
export const bibleTranslations = sqliteTable('bible_translations', {
  id: text('id').primaryKey(), // e.g. 'KJV', 'ESV'
  name: text('name').notNull(), // e.g. 'King James Version'
  language: text('language').notNull().default('English'), // e.g. 'English', 'Spanish'
  languageTag: text('language_tag'), // BCP 47 tag when known (nullable)
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
})

// 11. Bible Verses Table
export const bibleVerses = sqliteTable(
  'bible_verses',
  {
    id: text('id').primaryKey(), // e.g. 'KJV-1-1-1'
    translationId: text('translation_id')
      .notNull()
      .references(() => bibleTranslations.id, { onDelete: 'cascade' }),
    bookNumber: integer('book_number').notNull(), // 1-66
    chapter: integer('chapter').notNull(),
    verse: integer('verse').notNull(),
    text: text('text').notNull(),
    normalizedText: text('normalized_text'),
    searchText: text('search_text'),
    canonicalVerseId: text('canonical_verse_id').references(() => canonicalVerses.id)
  },
  (table) => ({
    lookupIdx: index('bible_verses_lookup_idx').on(
      table.translationId,
      table.bookNumber,
      table.chapter,
      table.verse
    ),
    canonicalVerseIdx: index('bible_verses_canonical_verse_id_idx').on(table.canonicalVerseId)
  })
)

export const canonicalTexts = sqliteTable(
  'canonical_texts',
  {
    id: text('id').primaryKey(),
    normalizedText: text('normalized_text').notNull(),
    searchText: text('search_text').notNull(),
    contentHash: text('content_hash').notNull()
  },
  (table) => ({
    hashUnique: uniqueIndex('canonical_texts_content_hash_unique').on(table.contentHash)
  })
)

export const retrievalChunks = sqliteTable(
  'chunks',
  {
    id: text('id').primaryKey(),
    canonicalTextId: text('canonical_text_id')
      .notNull()
      .references(() => canonicalTexts.id, { onDelete: 'cascade' }),
    chunkType: text('chunk_type').notNull(),
    pivotId: text('pivot_id')
      .notNull()
      .references(() => bibleTranslations.id, { onDelete: 'cascade' }),
    startVerseId: text('start_verse_id')
      .notNull()
      .references(() => canonicalVerses.id),
    endVerseId: text('end_verse_id')
      .notNull()
      .references(() => canonicalVerses.id),
    startSegmentIndex: integer('start_segment_index'),
    endSegmentIndex: integer('end_segment_index'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    occurrenceIdx: uniqueIndex('chunks_occurrence_unique').on(
      table.pivotId,
      table.chunkType,
      table.startVerseId,
      table.endVerseId,
      table.startSegmentIndex,
      table.endSegmentIndex
    ),
    pivotTypeIdx: index('chunks_pivot_type_idx').on(table.pivotId, table.chunkType),
    canonicalTextIdx: index('chunks_canonical_text_idx').on(table.canonicalTextId)
  })
)

export const embeddingIndexes = sqliteTable(
  'embedding_indexes',
  {
    id: text('id').primaryKey(),
    modelId: text('model_id').notNull(),
    pivotId: text('pivot_id').notNull(),
    dimension: integer('dimension').notNull(),
    quantization: text('quantization').notNull(),
    chunkProfileVersion: text('chunk_profile_version').notNull(),
    formatVersion: integer('format_version').notNull(),
    artifactPath: text('artifact_path').notNull(),
    rawChecksum: text('raw_checksum').notNull(),
    rowCount: integer('row_count').notNull(),
    dtype: integer('dtype').notNull(),
    headerByteCount: integer('header_byte_count').notNull(),
    ready: integer('ready', { mode: 'boolean' }).notNull().default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    keyUnique: uniqueIndex('embedding_indexes_key_unique').on(
      table.modelId,
      table.pivotId,
      table.dimension,
      table.quantization,
      table.chunkProfileVersion,
      table.formatVersion
    )
  })
)

export const embeddingEntries = sqliteTable(
  'embedding_entries',
  {
    indexId: text('index_id')
      .notNull()
      .references(() => embeddingIndexes.id, { onDelete: 'cascade' }),
    canonicalTextId: text('canonical_text_id')
      .notNull()
      .references(() => canonicalTexts.id, { onDelete: 'cascade' }),
    rowOffset: integer('row_offset').notNull()
  },
  (table) => ({
    textUnique: uniqueIndex('embedding_entries_text_unique').on(
      table.indexId,
      table.canonicalTextId
    ),
    offsetUnique: uniqueIndex('embedding_entries_offset_unique').on(table.indexId, table.rowOffset),
    offsetIdx: index('embedding_entries_index_offset_idx').on(table.indexId, table.rowOffset)
  })
)

// 12. Canonical Scripture Reference Tables (Epic 24 / VRS-107)
export const canons = sqliteTable('canons', {
  id: text('id').primaryKey(),
  name: text('name').notNull()
})

export const books = sqliteTable('books', {
  id: text('id').primaryKey(),
  testament: text('testament').notNull(),
  chapterCount: integer('chapter_count').notNull()
})

export const canonBooks = sqliteTable(
  'canon_books',
  {
    canonId: text('canon_id')
      .notNull()
      .references(() => canons.id, { onDelete: 'cascade' }),
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    position: integer('position').notNull()
  },
  (table) => ({
    pk: primaryKey({ columns: [table.canonId, table.bookId] }),
    canonPositionIdx: index('canon_books_canon_position_idx').on(table.canonId, table.position)
  })
)

export const canonicalVerses = sqliteTable(
  'canonical_verses',
  {
    id: text('id').primaryKey(),
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    chapter: integer('chapter').notNull(),
    verse: integer('verse').notNull(),
    ordinal: integer('ordinal').notNull()
  },
  (table) => ({
    ordinalIdx: index('canonical_verses_ordinal_idx').on(table.ordinal),
    lookupIdx: index('canonical_verses_lookup_idx').on(table.bookId, table.chapter, table.verse)
  })
)

// 13. Verse map exceptions (unmappable translation verses — input to VRS-110)
export const verseMapExceptions = sqliteTable(
  'verse_map_exceptions',
  {
    id: text('id').primaryKey(),
    translationId: text('translation_id')
      .notNull()
      .references(() => bibleTranslations.id, { onDelete: 'cascade' }),
    bibleVerseId: text('bible_verse_id')
      .notNull()
      .references(() => bibleVerses.id, { onDelete: 'cascade' }),
    bookNumber: integer('book_number').notNull(),
    chapter: integer('chapter').notNull(),
    verse: integer('verse').notNull(),
    reason: text('reason').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    resolvedAt: integer('resolved_at', { mode: 'timestamp' })
  },
  (table) => ({
    bibleVerseUnique: uniqueIndex('verse_map_exceptions_bible_verse_unique').on(table.bibleVerseId)
  })
)

export type VerseAlignmentKind = 'MERGED' | 'SPLIT' | 'OMITTED' | 'OFFSET'

export const verseAlignments = sqliteTable(
  'verse_alignments',
  {
    id: text('id').primaryKey(),
    translationId: text('translation_id').references(() => bibleTranslations.id, {
      onDelete: 'cascade'
    }),
    kind: text('kind').notNull().$type<VerseAlignmentKind>(),
    localBookNumber: integer('local_book_number'),
    localChapter: integer('local_chapter'),
    localVerseStart: integer('local_verse_start'),
    localVerseEnd: integer('local_verse_end'),
    canonicalVerseIdStart: text('canonical_verse_id_start').references(() => canonicalVerses.id),
    canonicalVerseIdEnd: text('canonical_verse_id_end').references(() => canonicalVerses.id),
    offsetBookId: text('offset_book_id').references(() => books.id),
    offsetChapterStart: integer('offset_chapter_start'),
    offsetChapterEnd: integer('offset_chapter_end'),
    offsetDelta: integer('offset_delta'),
    provenance: text('provenance').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    localUnique: uniqueIndex('verse_alignments_local_unique').on(
      table.translationId,
      table.kind,
      table.localBookNumber,
      table.localChapter,
      table.localVerseStart,
      table.localVerseEnd
    ),
    canonicalIdx: index('verse_alignments_canonical_idx').on(
      table.translationId,
      table.kind,
      table.canonicalVerseIdStart,
      table.canonicalVerseIdEnd
    )
  })
)

export type BookAliasKind =
  'DISPLAY_NAME' | 'ABBREVIATION' | 'ORDINAL_FORM' | 'COMMON_VARIANT' | 'MISSPELLING'

export const bookAliases = sqliteTable(
  'book_aliases',
  {
    id: text('id').primaryKey(),
    bookId: text('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    languageTag: text('language_tag').notNull(),
    alias: text('alias').notNull(),
    normalisedAlias: text('normalised_alias').notNull(),
    aliasKind: text('alias_kind').notNull().$type<BookAliasKind>()
  },
  (table) => ({
    langNormalisedUnique: uniqueIndex('book_aliases_lang_normalised_unique').on(
      table.languageTag,
      table.normalisedAlias
    ),
    bookLangIdx: index('book_aliases_book_lang_idx').on(table.bookId, table.languageTag)
  })
)

// 14. Favorite Scriptures Table
export const favoriteScriptures = sqliteTable('favorite_scriptures', {
  id: text('id').primaryKey(),
  bookNumber: integer('book_number').notNull(),
  bookName: text('book_name').notNull(),
  chapter: integer('chapter').notNull(),
  verseStart: integer('verse_start').notNull(),
  verseEnd: integer('verse_end').notNull(),
  segmentsJson: text('segments_json'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
})

// 15. Service runs + factual event stream (VRS-161 / Epic 31)
export const serviceRuns = sqliteTable('service_runs', {
  id: text('id').primaryKey(),
  /** Opaque optional association to ProjectMetadata.id — not a FK (VRS-083 owns plan reconciliation). */
  planId: text('plan_id'),
  title: text('title').notNull(),
  startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
  endedAt: integer('ended_at', { mode: 'timestamp' }),
  startSource: text('start_source').notNull(),
  status: text('status').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  /** Immutable capability freeze JSON (VRS-188). Null on legacy rows. */
  capabilitySnapshotJson: text('capability_snapshot_json'),
  /** Optional Service Review metadata (VRS-423). */
  series: text('series'),
  serviceType: text('service_type'),
  tagsJson: text('tags_json'),
  trimStartMs: integer('trim_start_ms'),
  trimEndMs: integer('trim_end_ms')
})

export const serviceEvents = sqliteTable(
  'service_events',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    eventType: text('event_type').notNull(),
    dataLevel: text('data_level').notNull(),
    source: text('source').notNull(),
    startMs: integer('start_ms').notNull(),
    endMs: integer('end_ms'),
    observedAt: integer('observed_at', { mode: 'timestamp' }).notNull(),
    confidence: real('confidence'),
    payloadJson: text('payload_json').notNull(),
    parentEventId: text('parent_event_id'),
    supersedesEventId: text('supersedes_event_id'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runSequenceUnique: uniqueIndex('service_events_run_sequence_unique').on(
      table.serviceRunId,
      table.sequence
    ),
    runStartMsIdx: index('service_events_run_start_ms_idx').on(table.serviceRunId, table.startMs)
  })
)

// 16. Append-only clock mapping segments (VRS-174 / Epic 33)
export const clockMappingSegments = sqliteTable(
  'clock_mapping_segments',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    sourceKind: text('source_kind').notNull(),
    sourceId: text('source_id').notNull(),
    sourceUnit: text('source_unit').notNull(),
    sourceAnchor: real('source_anchor').notNull(),
    serviceUsAnchor: integer('service_us_anchor').notNull(),
    rate: real('rate'),
    sampleRate: real('sample_rate'),
    frameRate: real('frame_rate'),
    dropFrame: integer('drop_frame', { mode: 'boolean' }),
    offsetUs: integer('offset_us').notNull(),
    driftEstimate: real('drift_estimate').notNull(),
    uncertaintyUs: integer('uncertainty_us').notNull(),
    observationStartUs: integer('observation_start_us').notNull(),
    observationEndUs: integer('observation_end_us'),
    quality: real('quality').notNull(),
    discontinuityReason: text('discontinuity_reason'),
    supersedesSegmentId: text('supersedes_segment_id'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    closedAt: integer('closed_at', { mode: 'timestamp' })
  },
  (table) => ({
    runSourceIdx: index('clock_mapping_segments_run_source_idx').on(
      table.serviceRunId,
      table.sourceKind,
      table.sourceId
    ),
    runOpenIdx: index('clock_mapping_segments_run_open_idx').on(
      table.serviceRunId,
      table.observationEndUs
    )
  })
)

// --- VRS-172 Canonical song / chord model ---

export const songVersions = sqliteTable(
  'song_versions',
  {
    id: text('id').primaryKey(),
    songId: text('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    label: text('label'),
    originalKey: text('original_key'),
    defaultKey: text('default_key'),
    tempoBpm: integer('tempo_bpm'),
    timeSignature: text('time_signature'),
    /** Immutable flat projection snapshot for pinned historical reads (VRS-172). */
    projectedLyrics: text('projected_lyrics'),
    projectedVerseArrangement: text('projected_verse_arrangement'),
    lyricReview: text('lyric_review', { mode: 'json' }).$type<
      import('../shared/songModel/lyricReview').LyricReviewSource
    >(),
    projectionSlideGroups: text('projection_slide_groups', { mode: 'json' }).$type<
      import('../shared/songModel/types').ProjectionSlideGroupRecord[]
    >(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    songIdx: index('song_versions_song_idx').on(table.songId)
  })
)

export const songSectionDefinitions = sqliteTable(
  'song_section_definitions',
  {
    id: text('id').primaryKey(),
    songVersionId: text('song_version_id')
      .notNull()
      .references(() => songVersions.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    label: text('label').notNull(),
    contentHash: text('content_hash').notNull(),
    ordinal: integer('ordinal').notNull()
  },
  (table) => ({
    versionIdx: index('song_section_definitions_version_idx').on(table.songVersionId)
  })
)

export const lyricLines = sqliteTable(
  'lyric_lines',
  {
    id: text('id').primaryKey(),
    definitionId: text('definition_id')
      .notNull()
      .references(() => songSectionDefinitions.id, { onDelete: 'cascade' }),
    ordinal: integer('ordinal').notNull(),
    displayText: text('display_text').notNull(),
    matchingText: text('matching_text').notNull()
  },
  (table) => ({
    definitionIdx: index('lyric_lines_definition_idx').on(table.definitionId)
  })
)

export const songArrangements = sqliteTable(
  'song_arrangements',
  {
    id: text('id').primaryKey(),
    songVersionId: text('song_version_id')
      .notNull()
      .references(() => songVersions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    performance: text('performance', { mode: 'json' }).$type<
      import('../shared/songModel/types').SongPerformanceAnnotations
    >(),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(true)
  },
  (table) => ({
    versionIdx: index('song_arrangements_version_idx').on(table.songVersionId)
  })
)

export const songSectionOccurrences = sqliteTable(
  'song_section_occurrences',
  {
    id: text('id').primaryKey(),
    arrangementId: text('arrangement_id')
      .notNull()
      .references(() => songArrangements.id, { onDelete: 'cascade' }),
    definitionId: text('definition_id')
      .notNull()
      .references(() => songSectionDefinitions.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    parseIndex: integer('parse_index').notNull(),
    performance: text('performance', { mode: 'json' }).$type<
      import('../shared/songModel/types').SongPerformanceAnnotations
    >(),
    label: text('label').notNull().default('')
  },
  (table) => ({
    arrangementIdx: index('song_section_occurrences_arrangement_idx').on(table.arrangementId)
  })
)

export const chordEvents = sqliteTable(
  'chord_events',
  {
    id: text('id').primaryKey(),
    lineId: text('line_id')
      .notNull()
      .references(() => lyricLines.id, { onDelete: 'cascade' }),
    anchorKind: text('anchor_kind').notNull(),
    startOffset: integer('start_offset'),
    endOffset: integer('end_offset'),
    boundaryPosition: text('boundary_position'),
    beat: real('beat'),
    measure: integer('measure'),
    sourceToken: text('source_token').notNull(),
    status: text('status').notNull(),
    rootPc: integer('root_pc'),
    accidental: text('accidental'),
    quality: text('quality'),
    extensionsJson: text('extensions_json'),
    bassRootPc: integer('bass_root_pc'),
    bassAccidental: text('bass_accidental'),
    warning: text('warning')
  },
  (table) => ({
    lineIdx: index('chord_events_line_idx').on(table.lineId)
  })
)

export const songAnomalyReviewDecisions = sqliteTable(
  'song_anomaly_review_decisions',
  {
    id: text('id').primaryKey(),
    songId: text('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    songVersionId: text('song_version_id')
      .notNull()
      .references(() => songVersions.id, { onDelete: 'cascade' }),
    findingKey: text('finding_key').notNull(),
    sourceHash: text('source_hash').notNull(),
    decision: text('decision').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    uniqueDecision: uniqueIndex('song_anomaly_review_decisions_unique_idx').on(
      table.songVersionId,
      table.findingKey
    )
  })
)

export const songTaxonomyReviewDecisions = sqliteTable(
  'song_taxonomy_review_decisions',
  {
    id: text('id').primaryKey(),
    songId: text('song_id')
      .notNull()
      .references(() => songs.id, { onDelete: 'cascade' }),
    songVersionId: text('song_version_id')
      .notNull()
      .references(() => songVersions.id, { onDelete: 'cascade' }),
    findingKey: text('finding_key').notNull(),
    sourceHash: text('source_hash').notNull(),
    decision: text('decision').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    uniqueDecision: uniqueIndex('song_taxonomy_review_decisions_unique_idx').on(
      table.songVersionId,
      table.findingKey
    )
  })
)

// 17. Transcript sessions / segments / analysis provenance (VRS-218 / Epic 38)
export const transcriptSessions = sqliteTable(
  'transcript_sessions',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    providerId: text('provider_id').notNull(),
    modelId: text('model_id').notNull(),
    backendId: text('backend_id').notNull(),
    language: text('language'),
    policyId: text('policy_id').notNull(),
    retentionMode: text('retention_mode').notNull(),
    status: text('status').notNull(),
    startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
    endedAt: integer('ended_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('transcript_sessions_run_idx').on(table.serviceRunId)
  })
)

export const transcriptSegments = sqliteTable(
  'transcript_segments',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => transcriptSessions.id, { onDelete: 'cascade' }),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    text: text('text').notNull(),
    cleanedText: text('cleaned_text'),
    contentHash: text('content_hash').notNull(),
    startServiceUs: integer('start_service_us'),
    endServiceUs: integer('end_service_us'),
    hypothesisWindowStartMs: integer('hypothesis_window_start_ms'),
    hypothesisWindowEndMs: integer('hypothesis_window_end_ms'),
    language: text('language'),
    confidence: real('confidence'),
    supersedesSegmentId: text('supersedes_segment_id'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    sessionSequenceUnique: uniqueIndex('transcript_segments_session_sequence_unique').on(
      table.sessionId,
      table.sequence
    ),
    runSeqIdx: index('transcript_segments_run_seq_idx').on(table.serviceRunId, table.sequence)
  })
)

export const analysisRuns = sqliteTable(
  'analysis_runs',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    sessionId: text('session_id').references(() => transcriptSessions.id, {
      onDelete: 'set null'
    }),
    featureId: text('feature_id').notNull(),
    taskId: text('task_id').notNull(),
    modelVersion: text('model_version'),
    runtimeVersion: text('runtime_version'),
    promptVersion: text('prompt_version'),
    schemaVersion: text('schema_version'),
    configVersion: text('config_version'),
    inputSegmentSequenceStart: integer('input_segment_sequence_start'),
    inputSegmentSequenceEnd: integer('input_segment_sequence_end'),
    sourceHashesJson: text('source_hashes_json').notNull(),
    status: text('status').notNull(),
    failureReason: text('failure_reason'),
    startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
    endedAt: integer('ended_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('analysis_runs_run_idx').on(table.serviceRunId, table.startedAt)
  })
)

export const serviceTimelineVersions = sqliteTable(
  'service_timeline_versions',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    featureId: text('feature_id').notNull(),
    taskId: text('task_id').notNull(),
    configVersion: text('config_version').notNull(),
    analysisRunId: text('analysis_run_id').references(() => analysisRuns.id, {
      onDelete: 'set null'
    }),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runVersionUnique: uniqueIndex('service_timeline_versions_run_version_unique').on(
      table.serviceRunId,
      table.version
    ),
    runStatusIdx: index('service_timeline_versions_run_status_idx').on(
      table.serviceRunId,
      table.status
    )
  })
)

export const serviceTimelineSegments = sqliteTable(
  'service_timeline_segments',
  {
    id: text('id').primaryKey(),
    timelineVersionId: text('timeline_version_id')
      .notNull()
      .references(() => serviceTimelineVersions.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    kind: text('kind').notNull(),
    phase: text('phase'),
    startServiceUs: integer('start_service_us').notNull(),
    endServiceUs: integer('end_service_us'),
    confidence: real('confidence'),
    evidenceEventIdsJson: text('evidence_event_ids_json').notNull(),
    linkedResourcesJson: text('linked_resources_json').notNull(),
    configVersion: text('config_version').notNull()
  },
  (table) => ({
    versionSequenceUnique: uniqueIndex('service_timeline_segments_version_sequence_unique').on(
      table.timelineVersionId,
      table.sequence
    )
  })
)

export const timelineOverrides = sqliteTable(
  'timeline_overrides',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    timelineVersionId: text('timeline_version_id')
      .notNull()
      .references(() => serviceTimelineVersions.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    targetSegmentIdsJson: text('target_segment_ids_json').notNull(),
    startServiceUs: integer('start_service_us'),
    endServiceUs: integer('end_service_us'),
    phase: text('phase'),
    note: text('note'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('timeline_overrides_run_idx').on(table.serviceRunId, table.createdAt)
  })
)

export const timelineConflicts = sqliteTable(
  'timeline_conflicts',
  {
    id: text('id').primaryKey(),
    timelineVersionId: text('timeline_version_id')
      .notNull()
      .references(() => serviceTimelineVersions.id, { onDelete: 'cascade' }),
    overrideId: text('override_id')
      .notNull()
      .references(() => timelineOverrides.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    detail: text('detail').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    versionIdx: index('timeline_conflicts_version_idx').on(table.timelineVersionId)
  })
)

/** Immutable plan identity/order captured at service start (VRS-222). */
export const servicePlanSnapshots = sqliteTable(
  'service_plan_snapshots',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    planId: text('plan_id'),
    itemsJson: text('items_json').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runUnique: uniqueIndex('service_plan_snapshots_run_unique').on(table.serviceRunId)
  })
)

export const planActualAlignmentVersions = sqliteTable(
  'plan_actual_alignment_versions',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    planSnapshotId: text('plan_snapshot_id')
      .notNull()
      .references(() => servicePlanSnapshots.id, { onDelete: 'cascade' }),
    timelineVersionId: text('timeline_version_id').references(() => serviceTimelineVersions.id, {
      onDelete: 'set null'
    }),
    featureId: text('feature_id').notNull(),
    taskId: text('task_id').notNull(),
    configVersion: text('config_version').notNull(),
    analysisRunId: text('analysis_run_id').references(() => analysisRuns.id, {
      onDelete: 'set null'
    }),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runVersionUnique: uniqueIndex('plan_actual_alignment_versions_run_version_unique').on(
      table.serviceRunId,
      table.version
    ),
    runStatusIdx: index('plan_actual_alignment_versions_run_status_idx').on(
      table.serviceRunId,
      table.status
    )
  })
)

export const planActualAlignmentPairs = sqliteTable(
  'plan_actual_alignment_pairs',
  {
    id: text('id').primaryKey(),
    alignmentVersionId: text('alignment_version_id')
      .notNull()
      .references(() => planActualAlignmentVersions.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    plannedItemId: text('planned_item_id'),
    actualOccurrenceId: text('actual_occurrence_id'),
    observation: text('observation').notNull(),
    confidence: real('confidence').notNull(),
    evidenceJson: text('evidence_json').notNull(),
    plannedDurationUs: integer('planned_duration_us'),
    actualDurationUs: integer('actual_duration_us')
  },
  (table) => ({
    versionSequenceUnique: uniqueIndex('plan_actual_alignment_pairs_version_sequence_unique').on(
      table.alignmentVersionId,
      table.sequence
    )
  })
)

export const planActualAlignmentOverrides = sqliteTable(
  'plan_actual_alignment_overrides',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    alignmentVersionId: text('alignment_version_id')
      .notNull()
      .references(() => planActualAlignmentVersions.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    targetPairIdsJson: text('target_pair_ids_json').notNull(),
    remappedPlannedItemId: text('remapped_planned_item_id'),
    remappedActualOccurrenceId: text('remapped_actual_occurrence_id'),
    note: text('note'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('plan_actual_alignment_overrides_run_idx').on(table.serviceRunId, table.createdAt)
  })
)

export const planActualAlignmentConflicts = sqliteTable(
  'plan_actual_alignment_conflicts',
  {
    id: text('id').primaryKey(),
    alignmentVersionId: text('alignment_version_id')
      .notNull()
      .references(() => planActualAlignmentVersions.id, { onDelete: 'cascade' }),
    overrideId: text('override_id')
      .notNull()
      .references(() => planActualAlignmentOverrides.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    detail: text('detail').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    versionIdx: index('plan_actual_alignment_conflicts_version_idx').on(table.alignmentVersionId)
  })
)

/** Versioned evidence-linked sermon topic detections (VRS-223). */
export const topicDetectionVersions = sqliteTable(
  'topic_detection_versions',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    featureId: text('feature_id').notNull(),
    taskId: text('task_id').notNull(),
    configVersion: text('config_version').notNull(),
    analysisRunId: text('analysis_run_id').references(() => analysisRuns.id, {
      onDelete: 'set null'
    }),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runVersionUnique: uniqueIndex('topic_detection_versions_run_version_unique').on(
      table.serviceRunId,
      table.version
    ),
    runStatusIdx: index('topic_detection_versions_run_status_idx').on(
      table.serviceRunId,
      table.status
    )
  })
)

export const topicOccurrences = sqliteTable(
  'topic_occurrences',
  {
    id: text('id').primaryKey(),
    versionId: text('version_id')
      .notNull()
      .references(() => topicDetectionVersions.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    taxonomyId: text('taxonomy_id').notNull(),
    startServiceUs: integer('start_service_us').notNull(),
    endServiceUs: integer('end_service_us').notNull(),
    confidence: real('confidence').notNull(),
    evidenceJson: text('evidence_json').notNull(),
    relatedIdsJson: text('related_ids_json').notNull(),
    configVersion: text('config_version').notNull()
  },
  (table) => ({
    versionSequenceUnique: uniqueIndex('topic_occurrences_version_sequence_unique').on(
      table.versionId,
      table.sequence
    )
  })
)

export const topicOverrides = sqliteTable(
  'topic_overrides',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    topicVersionId: text('topic_version_id')
      .notNull()
      .references(() => topicDetectionVersions.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    targetOccurrenceIdsJson: text('target_occurrence_ids_json').notNull(),
    relabelTaxonomyId: text('relabel_taxonomy_id'),
    splitAtServiceUs: integer('split_at_service_us'),
    note: text('note'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('topic_overrides_run_idx').on(table.serviceRunId, table.createdAt)
  })
)

export const topicConflicts = sqliteTable(
  'topic_conflicts',
  {
    id: text('id').primaryKey(),
    topicVersionId: text('topic_version_id')
      .notNull()
      .references(() => topicDetectionVersions.id, { onDelete: 'cascade' }),
    overrideId: text('override_id')
      .notNull()
      .references(() => topicOverrides.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    detail: text('detail').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    versionIdx: index('topic_conflicts_version_idx').on(table.topicVersionId)
  })
)

/** Versioned evidence-linked service facts (VRS-224). */
export const serviceFactVersions = sqliteTable(
  'service_fact_versions',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    featureId: text('feature_id').notNull(),
    taskId: text('task_id').notNull(),
    configVersion: text('config_version').notNull(),
    analysisRunId: text('analysis_run_id').references(() => analysisRuns.id, {
      onDelete: 'set null'
    }),
    status: text('status').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runVersionUnique: uniqueIndex('service_fact_versions_run_version_unique').on(
      table.serviceRunId,
      table.version
    ),
    runStatusIdx: index('service_fact_versions_run_status_idx').on(table.serviceRunId, table.status)
  })
)

export const serviceFactOccurrences = sqliteTable(
  'service_fact_occurrences',
  {
    id: text('id').primaryKey(),
    versionId: text('version_id')
      .notNull()
      .references(() => serviceFactVersions.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
    kind: text('kind').notNull(),
    status: text('status').notNull(),
    source: text('source').notNull(),
    startServiceUs: integer('start_service_us').notNull(),
    endServiceUs: integer('end_service_us').notNull(),
    confidence: real('confidence').notNull(),
    payloadJson: text('payload_json').notNull(),
    evidenceJson: text('evidence_json').notNull(),
    configVersion: text('config_version').notNull()
  },
  (table) => ({
    versionSequenceUnique: uniqueIndex('service_fact_occurrences_version_sequence_unique').on(
      table.versionId,
      table.sequence
    )
  })
)

export const serviceFactOverrides = sqliteTable(
  'service_fact_overrides',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    factVersionId: text('fact_version_id')
      .notNull()
      .references(() => serviceFactVersions.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    targetOccurrenceIdsJson: text('target_occurrence_ids_json').notNull(),
    editLabel: text('edit_label'),
    note: text('note'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('service_fact_overrides_run_idx').on(table.serviceRunId, table.createdAt)
  })
)

export const serviceFactConflicts = sqliteTable(
  'service_fact_conflicts',
  {
    id: text('id').primaryKey(),
    factVersionId: text('fact_version_id')
      .notNull()
      .references(() => serviceFactVersions.id, { onDelete: 'cascade' }),
    overrideId: text('override_id')
      .notNull()
      .references(() => serviceFactOverrides.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    detail: text('detail').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    versionIdx: index('service_fact_conflicts_version_idx').on(table.factVersionId)
  })
)

/** Versioned hierarchical service notes (VRS-225). */
export const serviceNoteVersions = sqliteTable(
  'service_note_versions',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    status: text('status').notNull(),
    featureId: text('feature_id').notNull(),
    taskId: text('task_id').notNull(),
    configVersion: text('config_version').notNull(),
    analysisRunId: text('analysis_run_id').references(() => analysisRuns.id, {
      onDelete: 'set null'
    }),
    documentJson: text('document_json').notNull(),
    sourceHashesJson: text('source_hashes_json').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runVersionUnique: uniqueIndex('service_note_versions_run_version_unique').on(
      table.serviceRunId,
      table.version
    ),
    runStatusIdx: index('service_note_versions_run_status_idx').on(table.serviceRunId, table.status)
  })
)

export const serviceNoteOverrides = sqliteTable(
  'service_note_overrides',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    noteVersionId: text('note_version_id')
      .notNull()
      .references(() => serviceNoteVersions.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    targetSectionId: text('target_section_id'),
    targetClaimId: text('target_claim_id'),
    payloadJson: text('payload_json').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('service_note_overrides_run_idx').on(table.serviceRunId, table.createdAt)
  })
)

export const serviceNoteConflicts = sqliteTable(
  'service_note_conflicts',
  {
    id: text('id').primaryKey(),
    noteVersionId: text('note_version_id')
      .notNull()
      .references(() => serviceNoteVersions.id, { onDelete: 'cascade' }),
    overrideId: text('override_id')
      .notNull()
      .references(() => serviceNoteOverrides.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    detail: text('detail').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    versionIdx: index('service_note_conflicts_version_idx').on(table.noteVersionId)
  })
)

/** Projected local service archive aggregate (VRS-269). */
export const archivedServices = sqliteTable(
  'archived_services',
  {
    serviceRunId: text('service_run_id')
      .primaryKey()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    contractVersion: integer('contract_version').notNull(),
    lifecycleState: text('lifecycle_state').notNull(),
    retentionJson: text('retention_json').notNull(),
    visibilityJson: text('visibility_json').notNull(),
    deletionGeneration: integer('deletion_generation').notNull(),
    evidenceRefsJson: text('evidence_refs_json').notNull(),
    provenanceJson: text('provenance_json').notNull(),
    tombstoneJson: text('tombstone_json'),
    reviewedParticipantRefsJson: text('reviewed_participant_refs_json').notNull(),
    archivedAt: integer('archived_at', { mode: 'timestamp' }).notNull(),
    finalizedAt: integer('finalized_at', { mode: 'timestamp' }),
    reopenedAt: integer('reopened_at', { mode: 'timestamp' }),
    payloadJson: text('payload_json').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    lifecycleIdx: index('archived_services_lifecycle_idx').on(table.lifecycleState),
    deletionGenIdx: index('archived_services_deletion_gen_idx').on(table.deletionGeneration)
  })
)

/** Versioned archive index generations — only one active at a time (VRS-269). */
export const archiveIndexGenerations = sqliteTable(
  'archive_index_generations',
  {
    id: text('id').primaryKey(),
    profileVersion: text('profile_version').notNull(),
    modelId: text('model_id').notNull(),
    chunkProfileVersion: text('chunk_profile_version').notNull(),
    status: text('status').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull(),
    ready: integer('ready', { mode: 'boolean' }).notNull(),
    rowCount: integer('row_count').notNull(),
    checksum: text('checksum').notNull(),
    exactMatrixBuilt: integer('exact_matrix_built', { mode: 'boolean' }).notNull(),
    exactMatrixRows: integer('exact_matrix_rows').notNull(),
    dimension: integer('dimension').notNull(),
    quantization: text('quantization').notNull(),
    errorMessage: text('error_message'),
    builtAt: integer('built_at', { mode: 'timestamp' }),
    activatedAt: integer('activated_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    activeIdx: index('archive_index_generations_active_idx').on(table.isActive),
    statusIdx: index('archive_index_generations_status_idx').on(table.status)
  })
)

/** Deterministic archive chunks belonging to one index generation (VRS-269). */
export const archiveChunks = sqliteTable(
  'archive_chunks',
  {
    id: text('id').primaryKey(),
    generationId: text('generation_id')
      .notNull()
      .references(() => archiveIndexGenerations.id, { onDelete: 'cascade' }),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    sourceKey: text('source_key').notNull(),
    sourceRecordId: text('source_record_id').notNull(),
    deletionGeneration: integer('deletion_generation').notNull(),
    ordinal: integer('ordinal').notNull(),
    text: text('text').notNull(),
    searchText: text('search_text').notNull(),
    contentHash: text('content_hash').notNull(),
    modelHash: text('model_hash').notNull(),
    metadataJson: text('metadata_json').notNull(),
    vectorInt8: blob('vector_int8'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    genSourceOrdinalUnique: uniqueIndex('archive_chunks_gen_source_ordinal_unique').on(
      table.generationId,
      table.sourceKey,
      table.serviceRunId,
      table.sourceRecordId,
      table.ordinal
    ),
    generationIdx: index('archive_chunks_generation_idx').on(table.generationId),
    runSourceIdx: index('archive_chunks_run_source_idx').on(table.serviceRunId, table.sourceKey),
    contentHashIdx: index('archive_chunks_content_hash_idx').on(table.contentHash)
  })
)

/** Idempotent archive ingest jobs keyed by run/source/deletion generation (VRS-269). */
export const archiveIngestJobs = sqliteTable(
  'archive_ingest_jobs',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    sourceKey: text('source_key').notNull(),
    deletionGeneration: integer('deletion_generation').notNull(),
    status: text('status').notNull(),
    sourceHash: text('source_hash').notNull(),
    checkpointJson: text('checkpoint_json').notNull(),
    errorMessage: text('error_message'),
    generationId: text('generation_id').references(() => archiveIndexGenerations.id, {
      onDelete: 'set null'
    }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
    startedAt: integer('started_at', { mode: 'timestamp' }),
    completedAt: integer('completed_at', { mode: 'timestamp' })
  },
  (table) => ({
    idempotencyUnique: uniqueIndex('archive_ingest_jobs_idempotency_unique').on(
      table.serviceRunId,
      table.sourceKey,
      table.deletionGeneration
    ),
    statusIdx: index('archive_ingest_jobs_status_idx').on(table.status)
  })
)

/** Saved archive search queries (VRS-272). Local-only. */
export const archiveSavedQueries = sqliteTable(
  'archive_saved_queries',
  {
    id: text('id').primaryKey(),
    schemaVersion: integer('schema_version').notNull(),
    name: text('name').notNull(),
    text: text('text').notNull(),
    filtersJson: text('filters_json').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    updatedAtIdx: index('archive_saved_queries_updated_at_idx').on(table.updatedAt),
    nameUnique: uniqueIndex('archive_saved_queries_name_unique').on(table.name)
  })
)

/** Curated evidence collections (VRS-272). */
export const archiveCollections = sqliteTable(
  'archive_collections',
  {
    id: text('id').primaryKey(),
    schemaVersion: integer('schema_version').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    itemCount: integer('item_count').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    updatedAtIdx: index('archive_collections_updated_at_idx').on(table.updatedAt),
    nameUnique: uniqueIndex('archive_collections_name_unique').on(table.name)
  })
)

/**
 * Collection items — stable evidence refs + optional manual notes (VRS-272).
 * `ref_identity` is a deterministic dedupe key derived from kind + id + version
 * + analysisRunId; the repository writes it so the DB can enforce uniqueness.
 */
export const archiveCollectionItems = sqliteTable(
  'archive_collection_items',
  {
    id: text('id').primaryKey(),
    collectionId: text('collection_id')
      .notNull()
      .references(() => archiveCollections.id, { onDelete: 'cascade' }),
    refKind: text('ref_kind').notNull(),
    refId: text('ref_id').notNull(),
    refJson: text('ref_json').notNull(),
    refIdentity: text('ref_identity').notNull(),
    manualNote: text('manual_note'),
    sortOrder: integer('sort_order').notNull(),
    addedAt: integer('added_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    collectionIdx: index('archive_collection_items_collection_idx').on(
      table.collectionId,
      table.sortOrder
    ),
    dedupeUnique: uniqueIndex('archive_collection_items_dedupe_unique').on(
      table.collectionId,
      table.refIdentity
    )
  })
)

/**
 * Post-service speaker diarization runs (VRS-276).
 * Anonymous cluster/turn evidence pinned to a retained recording + transcript.
 * Never person identity — see `src/shared/speakerDiarization/diarizationRun.ts`
 * for the invariant. Reruns append a new `version` row and mark prior
 * `version_status` as SUPERSEDED; prior rows are retained so reviewer refs
 * (VRS-278) stay resolvable.
 */
export const diarizationRuns = sqliteTable(
  'diarization_runs',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    recordingId: text('recording_id').notNull(),
    version: integer('version').notNull(),
    status: text('status').notNull(),
    versionStatus: text('version_status').notNull(),
    profileId: text('profile_id').notNull(),
    featureId: text('feature_id').notNull(),
    taskId: text('task_id').notNull(),
    configVersion: text('config_version').notNull(),
    analysisRunId: text('analysis_run_id').references(() => analysisRuns.id, {
      onDelete: 'set null'
    }),
    sourceHashesJson: text('source_hashes_json').notNull(),
    failureReason: text('failure_reason'),
    startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
    endedAt: integer('ended_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runVersionUnique: uniqueIndex('diarization_runs_run_version_unique').on(
      table.serviceRunId,
      table.version
    ),
    runStatusIdx: index('diarization_runs_run_status_idx').on(
      table.serviceRunId,
      table.versionStatus
    ),
    recordingIdx: index('diarization_runs_recording_idx').on(table.recordingId)
  })
)

export const speakerClusters = sqliteTable(
  'speaker_clusters',
  {
    id: text('id').primaryKey(),
    diarizationRunId: text('diarization_run_id')
      .notNull()
      .references(() => diarizationRuns.id, { onDelete: 'cascade' }),
    /** Anonymous label (unknown | speaker_* | cluster_*). Never person identity. */
    label: text('label').notNull(),
    anonymous: integer('anonymous', { mode: 'boolean' }).notNull().default(true),
    sourceTurnCount: integer('source_turn_count').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('speaker_clusters_run_idx').on(table.diarizationRunId)
  })
)

export const speakerTurns = sqliteTable(
  'speaker_turns',
  {
    id: text('id').primaryKey(),
    diarizationRunId: text('diarization_run_id')
      .notNull()
      .references(() => diarizationRuns.id, { onDelete: 'cascade' }),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    recordingId: text('recording_id').notNull(),
    speakerClusterId: text('speaker_cluster_id').references(() => speakerClusters.id, {
      onDelete: 'set null'
    }),
    source: text('source').notNull(),
    stale: integer('stale', { mode: 'boolean' }).notNull().default(false),
    transcriptSegmentIdsJson: text('transcript_segment_ids_json').notNull(),
    startServiceUs: integer('start_service_us'),
    endServiceUs: integer('end_service_us'),
    overlap: integer('overlap', { mode: 'boolean' }).notNull().default(false),
    gapAfterUs: integer('gap_after_us'),
    confidence: real('confidence'),
    notes: text('notes'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('speaker_turns_run_idx').on(table.diarizationRunId),
    serviceRunIdx: index('speaker_turns_service_run_idx').on(table.serviceRunId),
    sourceIdx: index('speaker_turns_source_idx').on(table.diarizationRunId, table.source)
  })
)

/**
 * Reviewed identity tables (VRS-277).
 *
 * Identity lives here — never on `speaker_turns` / `speaker_clusters`
 * (VRS-276 `FORBIDDEN_IDENTITY_COLUMNS`). See
 * `src/shared/speakerIdentity/index.ts` for the shared contracts and the
 * `FORBIDDEN_SENSITIVE_TRAIT_COLUMNS` + biometric invariants asserted by
 * `tests/unit/speakerIdentity/identity*Invariant.test.ts`.
 */
export const persons = sqliteTable(
  'persons',
  {
    id: text('id').primaryKey(),
    /** User-supplied display name (1..120 chars, no line breaks). */
    displayName: text('display_name').notNull(),
    /** Enum on the shared side — DB stores narrow string; validated in repo. */
    role: text('role').notNull().default('unspecified'),
    pronounsHint: text('pronouns_hint'),
    notes: text('notes'),
    status: text('status').notNull().default('ACTIVE'),
    deletionGeneration: integer('deletion_generation').notNull().default(0),
    /**
     * Self-reference — when merged, this row becomes TOMBSTONED and points
     * at the surviving id so historical archive refs stay resolvable.
     * `ON DELETE SET NULL` guards against dangling redirects.
     */
    mergedIntoPersonId: text('merged_into_person_id').references(
      (): AnySQLiteColumn => persons.id,
      { onDelete: 'set null' }
    ),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    statusIdx: index('persons_status_idx').on(table.status),
    deletionGenIdx: index('persons_deletion_generation_idx').on(table.deletionGeneration)
  })
)

export const serviceParticipants = sqliteTable(
  'service_participants',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    /** 'ANONYMOUS' | 'PERSON_LINKED'. */
    kind: text('kind').notNull(),
    /**
     * `SET NULL` so hard-deleting a person flips its participants to
     * anonymous rather than shattering the assignment chain.
     */
    personId: text('person_id').references(() => persons.id, { onDelete: 'set null' }),
    /**
     * Operator label ("Participant A"). Zod refuses labels that match
     * `unknown | speaker_* | cluster_*` so anonymous participants can never
     * masquerade as VRS-276 diarization clusters.
     */
    /** Archive links are editorial metadata only. Never attribute legacy audio to them. */
    reviewOnly: integer('review_only', { mode: 'boolean' }).notNull().default(false),
    displayLabel: text('display_label').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('service_participants_run_idx').on(table.serviceRunId),
    personIdx: index('service_participants_person_idx').on(table.personId),
    // Corrections preserve historical participants and may keep the same service label.
    runLabelIdx: index('service_participants_run_label_idx').on(
      table.serviceRunId,
      table.displayLabel
    )
  })
)

/**
 * Model output — never identity. Only an explicit reviewer accept can turn a
 * suggestion into a `SpeakerAssignment`. `status` transitions to STALE when
 * the parent `diarization_runs.version_status` becomes SUPERSEDED unless the
 * suggestion has already been ACCEPTED/REJECTED.
 *
 * Declared before `speakerAssignments` so `accepted_from_suggestion_id` on
 * assignments can FK-reference it directly. The reverse pointer
 * `accepted_assignment_id` here is intentionally not a DB FK — it is
 * written in the same transaction as the assignment insert and the
 * bidirectional FK would create an unresolvable creation-order deadlock.
 */
export const speakerSuggestions = sqliteTable(
  'speaker_suggestions',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    diarizationRunId: text('diarization_run_id')
      .notNull()
      .references(() => diarizationRuns.id, { onDelete: 'cascade' }),
    speakerClusterId: text('speaker_cluster_id')
      .notNull()
      .references(() => speakerClusters.id, { onDelete: 'cascade' }),
    suggestedPersonId: text('suggested_person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    /** 'manual_hint' | 'recognition_pending' (VRS-280 writer). */
    origin: text('origin').notNull(),
    confidence: real('confidence'),
    profileVersion: text('profile_version'),
    /** 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'STALE'. */
    status: text('status').notNull().default('PENDING'),
    /** Opaque back-pointer set on accept — not a DB FK (see above). */
    acceptedAssignmentId: text('accepted_assignment_id'),
    rejectedReason: text('rejected_reason'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    resolvedAt: integer('resolved_at', { mode: 'timestamp' })
  },
  (table) => ({
    runStatusIdx: index('speaker_suggestions_run_status_idx').on(table.serviceRunId, table.status),
    diarizationStatusIdx: index('speaker_suggestions_diarization_status_idx').on(
      table.diarizationRunId,
      table.status
    ),
    personIdx: index('speaker_suggestions_person_idx').on(table.suggestedPersonId),
    clusterIdx: index('speaker_suggestions_cluster_idx').on(table.speakerClusterId)
  })
)

/**
 * Append-only reviewer link between an anonymous VRS-276 cluster/turn and a
 * `ServiceParticipant`. Corrections never mutate the source row — they
 * insert a new row with `supersedes_assignment_id` pointing at it.
 */
export const speakerAssignments = sqliteTable(
  'speaker_assignments',
  {
    id: text('id').primaryKey(),
    serviceRunId: text('service_run_id')
      .notNull()
      .references(() => serviceRuns.id, { onDelete: 'cascade' }),
    diarizationRunId: text('diarization_run_id')
      .notNull()
      .references(() => diarizationRuns.id, { onDelete: 'cascade' }),
    serviceParticipantId: text('service_participant_id')
      .notNull()
      .references(() => serviceParticipants.id, { onDelete: 'cascade' }),
    /** 'CLUSTER' | 'TURN'. */
    scope: text('scope').notNull(),
    /** SET NULL so stale evidence never breaks the historical chain. */
    speakerClusterId: text('speaker_cluster_id').references(() => speakerClusters.id, {
      onDelete: 'set null'
    }),
    speakerTurnId: text('speaker_turn_id').references(() => speakerTurns.id, {
      onDelete: 'set null'
    }),
    /** 'reviewer' | 'suggestion_accepted'. */
    source: text('source').notNull(),
    acceptedFromSuggestionId: text('accepted_from_suggestion_id').references(
      () => speakerSuggestions.id,
      { onDelete: 'set null' }
    ),
    /** Self-reference — append-only correction chain. SET NULL preserves history. */
    supersedesAssignmentId: text('supersedes_assignment_id').references(
      (): AnySQLiteColumn => speakerAssignments.id,
      { onDelete: 'set null' }
    ),
    reviewerNoteExcerpt: text('reviewer_note_excerpt'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    runIdx: index('speaker_assignments_run_idx').on(table.serviceRunId),
    diarizationIdx: index('speaker_assignments_diarization_idx').on(table.diarizationRunId),
    participantIdx: index('speaker_assignments_participant_idx').on(table.serviceParticipantId),
    clusterIdx: index('speaker_assignments_cluster_idx').on(table.speakerClusterId),
    turnIdx: index('speaker_assignments_turn_idx').on(table.speakerTurnId),
    supersedesIdx: index('speaker_assignments_supersedes_idx').on(table.supersedesAssignmentId)
  })
)

/**
 * Pre-biometric consent bookkeeping. VRS-277 does not persist templates or
 * embeddings — this table records *permission* to derive one in VRS-280+.
 */
export const voiceEnrollmentConsents = sqliteTable(
  'voice_enrollment_consents',
  {
    id: text('id').primaryKey(),
    personId: text('person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    /** 'speaker.recognition.local'. */
    purpose: text('purpose').notNull(),
    /** 'GRANTED' | 'REVOKED' | 'EXPIRED'. */
    status: text('status').notNull().default('GRANTED'),
    /** VRS-279 profile pinned at grant time. */
    profileVersion: text('profile_version').notNull(),
    grantedAt: integer('granted_at', { mode: 'timestamp' }).notNull(),
    revokedAt: integer('revoked_at', { mode: 'timestamp' }),
    expiresAt: integer('expires_at', { mode: 'timestamp' }),
    /** Set on revoke; enables VRS-280+ derivative purges. */
    deletionGenerationOnRevoke: integer('deletion_generation_on_revoke'),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    personIdx: index('voice_enrollment_consents_person_idx').on(table.personId),
    statusIdx: index('voice_enrollment_consents_status_idx').on(table.status)
  })
)

/**
 * Monotonic identity deletion bookkeeping. Downstream stores (VRS-280
 * templates, VRS-281 adaptation profiles, VRS-283 graph edges) read the max
 * generation for a scope to know what to invalidate before serving.
 */
export const identityDeletionGenerations = sqliteTable(
  'identity_deletion_generations',
  {
    id: text('id').primaryKey(),
    /** 'PERSON' | 'PARTICIPANT' | 'CONSENT'. */
    scope: text('scope').notNull(),
    /** Polymorphic id; not a FK because the target row may already be gone. */
    scopeId: text('scope_id').notNull(),
    generation: integer('generation').notNull(),
    /** Serialized `IdentityCascadeTarget[]`. */
    cascadeTargetsJson: text('cascade_targets_json').notNull(),
    /** Enumerated `IdentityDeletionReason`. */
    reason: text('reason').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull()
  },
  (table) => ({
    scopeGenerationUnique: uniqueIndex('identity_deletion_generations_scope_generation_unique').on(
      table.scope,
      table.scopeId,
      table.generation
    ),
    scopeIdx: index('identity_deletion_generations_scope_idx').on(table.scope, table.scopeId),
    createdIdx: index('identity_deletion_generations_created_idx').on(table.createdAt)
  })
)
