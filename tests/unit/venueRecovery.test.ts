import { cueCode, routingProblem, type Venue } from '../../src/shared/venue'
import type { ProjectSlide } from '../../src/shared/types'
const screen = {
  id: 1,
  label: 'Hall',
  isPrimary: false,
  bounds: { x: 0, y: 0, width: 1280, height: 720 }
}
const venue: Venue = {
  name: 'Church',
  screens: [screen],
  aspect: '16:9',
  outputs: {
    audience: { id: 'audience', backgroundMode: 'theme', displayId: 1, enabled: true },
    stage: { id: 'stage', backgroundMode: 'black' },
    stream: { id: 'stream', backgroundMode: 'transparent', enabled: true }
  },
  stageRoutes: { formatVersion: 1, routes: [] }
}
test('rejects missing, reassigned and duplicated displays while allowing windowed capture', () => {
  expect(routingProblem(venue, [screen], [])).toBe('')
  expect(routingProblem(venue, [], [])).toMatch(/missing/)
  expect(routingProblem(venue, [{ ...screen, isPrimary: true }], [])).toMatch(/changed/)
  const routes: Venue['stageRoutes'] = {
    formatVersion: 1,
    routes: [
      {
        id: 'one',
        name: 'Band',
        enabled: true,
        displayId: 1,
        bindingStatus: 'available',
        profileId: 'a'
      }
    ]
  }
  expect(routingProblem({ ...venue, stageRoutes: routes }, [screen], [])).toMatch(/profile/)
  expect(routingProblem({ ...venue, stageRoutes: routes }, [screen], ['a'])).toMatch(/Multiple/)
})
test('cue survives regenerated ids, rejects changed words and invalid positions', () => {
  const code = (id: string, text: string, slide = 0): string =>
    cueCode(
      [{ id, title: 'Welcome', type: 'song' }],
      { [id]: [{ text } as ProjectSlide] },
      0,
      slide
    )
  expect(code('one', 'hello')).toBe(code('two', 'hello'))
  expect(code('one', 'hello')).not.toBe(code('two', 'bye'))
  expect(code('one', 'hello', 1)).toBe('')
})
