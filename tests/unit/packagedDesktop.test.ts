import { executable, isolatedEnv, tools, report } from '../packaged/settings'
import { basename } from 'node:path'

it('isolates PATH regardless of Windows key casing and removes tool overrides', () => {
  const env = isolatedEnv(
    {
      PATH: 'dev',
      Path: 'more',
      NODE_PATH: 'source',
      FFMPEG_PATH: 'ffmpeg',
      VERSAI_CACHE: 'private',
      SystemRoot: 'os',
      ComSpec: 'shell'
    },
    'empty'
  )
  expect(env).toEqual({ PATH: 'empty', SystemRoot: 'os', ComSpec: 'shell' })
})
it('locates native desktop executables and platform tools', () => {
  expect(basename(executable('win32', 'x64'))).toBe('VersAI.exe')
  expect(executable('darwin', 'arm64')).toContain('mac-arm64')
  expect(basename(executable('linux', 'x64'))).toBe('versai-electron')
  expect(tools('r', 'win32', 'x64').map((p) => basename(p))).toEqual(['ffmpeg.exe', 'ffprobe.exe'])
  expect(tools('r', 'darwin', 'arm64')[1]).toContain('app.asar.unpacked')
})
it('keeps failure reports free of paths and distinguishes untested steps', () => {
  expect(report('media')).toMatchObject({
    status: 'failed',
    checks: { launch: 'passed', media: 'failed', exit: 'skipped' }
  })
  expect(report(null)).toMatchObject({
    status: 'passed',
    checks: { exit: 'passed' },
    manual: { installer: 'skipped', devices: 'skipped' }
  })
  expect(JSON.stringify(report('launch'))).not.toContain(process.cwd())
})

it('separates automatic payload installation from manual verification and failed cleanup', () => {
  expect(report('package', 'deb')).toMatchObject({
    automatedInstall: 'unverified',
    manual: { installer: 'skipped' }
  })
  expect(report('cleanup', 'nsis')).toMatchObject({
    status: 'failed',
    automatedInstall: 'passed',
    checks: { exit: 'passed', cleanup: 'failed' },
    manual: { installer: 'skipped' }
  })
  expect(report(null, 'app-bundle')).toMatchObject({
    status: 'passed',
    manual: { installer: 'skipped' }
  })
})
