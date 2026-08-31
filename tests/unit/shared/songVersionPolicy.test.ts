import { buildSongAgendaItem } from '../../../src/renderer/src/agenda/addToAgendaBuilders'
import {
  parseLibrarySongIdFromAgendaItemId,
  resolveSongVersionForLiveBind
} from '../../../src/renderer/src/live/lyricTrackingLiveBind'

describe('VRS-172 agenda + Live version policy', () => {
  it('pins librarySongId and tip version at agenda prepare', () => {
    const plan = buildSongAgendaItem({
      now: 1000,
      song: {
        id: 'lib-1',
        title: 'Test',
        lyrics: 'Hello',
        latestVersionId: 'ver-1'
      }
    })
    expect(plan.item.librarySongId).toBe('lib-1')
    expect(plan.item.songVersionId).toBe('ver-1')
    expect(plan.item.songVersionPolicy).toBe('pinned')
    expect(parseLibrarySongIdFromAgendaItemId(plan.item.id)).toBe('lib-1')
  })

  it('resolves follow_latest to tip and pinned to item version id', () => {
    const song = { id: 'lib-1', lyrics: 'Tip lyrics', latestVersionId: 'ver-2' }
    const follow = resolveSongVersionForLiveBind(
      {
        id: 'song-lib-1-1',
        title: 'T',
        type: 'song',
        librarySongId: 'lib-1',
        songVersionId: 'ver-1',
        songVersionPolicy: 'follow_latest'
      },
      song
    )
    expect(follow.songVersionId).toBe('ver-2')

    const pinned = resolveSongVersionForLiveBind(
      {
        id: 'song-lib-1-1',
        title: 'T',
        type: 'song',
        librarySongId: 'lib-1',
        songVersionId: 'ver-1',
        songVersionPolicy: 'pinned'
      },
      song
    )
    expect(pinned.songVersionId).toBe('ver-1')
  })
})
