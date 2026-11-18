import { migrateScriptureProjectItems } from '../../src/shared/scriptureReference'
import { isValidProjectData } from '../../src/main/ipc/handlers/project'
import { buildAutosaveSnapshot } from '../../src/renderer/src/autosave/engine'
import type { ProjectData, ProjectItem, ProjectSlide } from '../../src/shared/types'

jest.mock('electron', () => ({
  ipcMain: { handle: jest.fn(), on: jest.fn() },
  dialog: { showOpenDialog: jest.fn() },
  screen: { getAllDisplays: jest.fn(), getPrimaryDisplay: jest.fn(), on: jest.fn() },
  app: { getPath: jest.fn(), isPackaged: false }
}))

const metadata = {
  id: 'proj-1',
  name: 'Sunday',
  path: '/tmp/sunday',
  lastModified: 1
}

const scriptureItem: ProjectItem = {
  id: 'scripture-1',
  title: 'John 3:16 (KJV)',
  type: 'scripture',
  notes: 'Gospel',
  filePath: '/media/bg.jpg',
  mediaType: 'image',
  loop: false,
  preload: 'auto',
  librarySlideId: 'deck-lib-1',
  libraryMediaId: 'media-lib-1',
  scriptureSelection: {
    translationId: 'KJV',
    segments: [{ bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }]
  }
}

const slide: ProjectSlide = {
  id: 'scripture-1-0',
  text: 'For God so loved the world',
  notes: 'cue'
}

function persistProject(data: ProjectData): unknown {
  return JSON.parse(JSON.stringify(data)) as unknown
}

describe('project save/load round-trip', () => {
  it('preserves every declared ProjectItem field including scriptureSelection', () => {
    const saved: ProjectData = {
      metadata,
      items: [scriptureItem],
      slidesData: { 'scripture-1': [slide] }
    }
    const loaded = persistProject(saved)
    expect(isValidProjectData(loaded)).toBe(true)
    const parsed = loaded as ProjectData
    expect(parsed.items[0]).toEqual(scriptureItem)
    expect(parsed.slidesData['scripture-1'][0]).toEqual(slide)
  })

  it('accepts a legacy item without scriptureSelection', () => {
    const saved: ProjectData = {
      metadata,
      items: [{ id: 'song-1', title: 'Grace', type: 'song' }],
      slidesData: {}
    }
    expect(isValidProjectData(persistProject(saved))).toBe(true)
  })

  it('migrates legacy scriptureRef on load', () => {
    const legacy = {
      id: 'scripture-1',
      title: 'John 3:16 (KJV)',
      type: 'scripture',
      scriptureRef: {
        bookNumber: 43,
        bookName: 'John',
        chapter: 3,
        verseStart: 16,
        verseEnd: null,
        translationId: 'KJV'
      }
    }
    const migrated = migrateScriptureProjectItems([legacy as never])[0]
    expect(migrated.scriptureSelection).toEqual({
      translationId: 'KJV',
      segments: [{ bookNumber: 43, bookName: 'John', chapter: 3, start: 16, end: 16 }]
    })
  })

  it('round-trips secondaryTranslationId including null and absent', () => {
    const withSecondary: ProjectItem = {
      ...scriptureItem,
      scriptureSelection: {
        translationId: 'KJV',
        secondaryTranslationId: 'ESV',
        segments: scriptureItem.scriptureSelection!.segments
      }
    }
    const withNull: ProjectItem = {
      ...scriptureItem,
      id: 'scripture-2',
      scriptureSelection: {
        translationId: 'KJV',
        secondaryTranslationId: null,
        segments: scriptureItem.scriptureSelection!.segments
      }
    }
    for (const item of [withSecondary, withNull, scriptureItem]) {
      const saved: ProjectData = {
        metadata,
        items: [item],
        slidesData: { [item.id]: [slide] }
      }
      const loaded = persistProject(saved) as ProjectData
      expect(loaded.items[0].scriptureSelection).toEqual(item.scriptureSelection)
    }
  })

  it('round-trips the same item through an autosave snapshot', () => {
    const snapshot = buildAutosaveSnapshot({
      project: metadata,
      items: [scriptureItem],
      slidesByItemId: { 'scripture-1': [slide] },
      session: {
        activeId: 'scripture-1',
        liveId: '',
        activeSlideId: slide.id,
        liveSlideId: ''
      },
      savedAt: 42
    })
    const loaded = JSON.parse(JSON.stringify(snapshot)) as typeof snapshot
    expect(loaded.items[0]).toEqual(scriptureItem)
    expect(loaded.slidesByItemId['scripture-1'][0]).toEqual(slide)
  })

  it('rejects missing metadata and non-array items', () => {
    expect(isValidProjectData(null)).toBe(false)
    expect(isValidProjectData({ items: [] })).toBe(false)
    expect(isValidProjectData({ metadata: { id: 'x', name: 'y' }, items: 'nope' })).toBe(false)
  })
})
