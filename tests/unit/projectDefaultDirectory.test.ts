import path from 'path'
import { resolveDefaultProjectDirectory } from '../../src/main/ipc/handlers/project'

describe('resolveDefaultProjectDirectory', () => {
  it('prefers configured defaultLocation when non-empty and trims whitespace', () => {
    const result = resolveDefaultProjectDirectory(
      '  C:\\Users\\Operator\\Plans  ',
      () => 'C:\\Users\\Operator\\Documents'
    )
    expect(result).toBe('C:\\Users\\Operator\\Plans')
  })

  it('falls back to <Documents>/VersAI when defaultLocation is unset or whitespace', () => {
    const docsDir = path.join('Users', 'Operator', 'Documents')
    expect(resolveDefaultProjectDirectory('', () => docsDir)).toBe(path.join(docsDir, 'VersAI'))
    expect(resolveDefaultProjectDirectory('   ', () => docsDir)).toBe(path.join(docsDir, 'VersAI'))
    expect(resolveDefaultProjectDirectory(undefined, () => docsDir)).toBe(
      path.join(docsDir, 'VersAI')
    )
  })

  it('falls back to <userData>/VersAI if documents path throws or is empty', () => {
    const userDataDir = path.join('Users', 'Operator', 'AppData', 'VersAI')
    const result = resolveDefaultProjectDirectory(
      undefined,
      () => {
        throw new Error('unavailable')
      },
      () => userDataDir
    )
    expect(result).toBe(path.join(userDataDir, 'VersAI'))
  })

  it('returns empty string when all path sources fail', () => {
    const result = resolveDefaultProjectDirectory(
      undefined,
      () => '',
      () => ''
    )
    expect(result).toBe('')
  })
})
