import { ffprobeModulePath, bundledFFprobe } from '../../src/media/mediaToolPaths'
import {
  verifyMacToolArchitectures,
  executable,
  isolatedEnv,
  tools,
  report
} from '../packaged/settings'
import { join, basename } from 'node:path'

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

it('resolves only the selected host tool in the unpacked dependency tree', () => {
  for (const [platform, arch, path] of [
    ['darwin', 'arm64', '@ffprobe-installer/darwin-arm64/ffprobe'],
    ['darwin', 'x64', 'ffprobe-static/bin/darwin/x64/ffprobe'],
    ['linux', 'x64', 'ffprobe-static/bin/linux/x64/ffprobe'],
    ['win32', 'x64', 'ffprobe-static/bin/win32/x64/ffprobe.exe']
  ] as const) {
    expect(ffprobeModulePath(platform, arch)).toBe(path)
    expect(tools('r', platform, arch)[1]).toBe(join('r', 'app.asar.unpacked', 'node_modules', path))
  }
  expect(bundledFFprobe(() => '/resources/app.asar/node_modules/probe')).toBe(
    '/resources/app.asar.unpacked/node_modules/probe'
  )
  expect(bundledFFprobe(() => String.raw`C:\App\app.asar\probe.exe`)).toBe(
    String.raw`C:\App\app.asar.unpacked\probe.exe`
  )
  expect(
    bundledFFprobe(() => {
      throw Error('Missing package')
    })
  ).toBe('')
})

it.each([
  ['arm64', 'arm64'],
  ['x64', 'x86_64']
])('qualifies both media executables on %s Macs', (arch, slice) => {
  const run = jest.fn()
  verifyMacToolArchitectures(['encoder', 'probe'], 'darwin', arch, run)
  expect(run.mock.calls).toEqual(
    ['encoder', 'probe'].map((path) => ['/usr/bin/lipo', [path, '-verify_arch', slice]])
  )
})

it.each(['encoder', 'probe'])('fails qualification for an incompatible %s', (bad) => {
  expect(() =>
    verifyMacToolArchitectures(['encoder', 'probe'], 'darwin', 'arm64', (_, args) => {
      if (args[0] === bad) throw Error('Missing native slice')
    })
  ).toThrow('Missing native slice')
})

it('rejects unknown Mac architectures and skips Mac checks elsewhere', () => {
  const run = jest.fn()
  expect(() => verifyMacToolArchitectures(['probe'], 'darwin', 'ia32', run)).toThrow('Unsupported')
  for (const platform of ['linux', 'win32'] as const)
    verifyMacToolArchitectures(['probe'], platform, 'x64', run)
  expect(run).not.toHaveBeenCalled()
})
