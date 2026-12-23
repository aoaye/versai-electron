import { join, resolve } from 'node:path'

export function executable(platform: NodeJS.Platform, arch: string): string {
  if (platform === 'linux') return resolve('dist/linux-unpacked/versai-electron')
  if (platform === 'win32') return resolve('dist/win-unpacked/VersAI.exe')
  if (platform === 'darwin')
    return resolve(
      arch === 'arm64' ? 'dist/mac-arm64' : 'dist/mac',
      'VersAI.app/Contents/MacOS/VersAI'
    )
  throw Error('Unsupported host')
}
export function isolatedEnv(source: NodeJS.ProcessEnv, empty: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(source)) {
    if (
      value &&
      /^(SystemRoot|ComSpec|WINDIR|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|TMPDIR|HOME|USER|LANG|DISPLAY|XAUTHORITY|XDG_RUNTIME_DIR|DBUS_SESSION_BUS_ADDRESS|XDG_SESSION_TYPE|ELECTRON_OZONE_PLATFORM_HINT)$/i.test(
        key
      )
    )
      env[key] = value
  }
  return { ...env, PATH: empty }
}
export function tools(resources: string, platform: NodeJS.Platform, arch: string): string[] {
  const root = join(resources, 'app.asar.unpacked', 'node_modules')
  const ext = platform === 'win32' ? '.exe' : ''
  return [
    join(root, 'ffmpeg-static', 'ffmpeg' + ext),
    join(root, 'ffprobe-static', 'bin', platform, arch, 'ffprobe' + ext)
  ]
}
export const phases = [
  'package',
  'launch',
  'media',
  'fallback',
  'captions',
  'plan',
  'quit',
  'restart',
  'persistence',
  'exit'
] as const
export type Phase = (typeof phases)[number]
export function report(phase: Phase | null): object {
  return {
    os: process.platform,
    arch: process.arch,
    artifact: 'electron-builder --dir',
    status: phase ? 'failed' : 'passed',
    checks: Object.fromEntries(
      phases.map((key, i) => [
        key,
        !phase || i < phases.indexOf(phase) ? 'passed' : key === phase ? 'failed' : 'skipped'
      ])
    ),
    manual: {
      installer: 'skipped',
      devices: 'skipped',
      displays: 'skipped',
      ndi: 'skipped',
      powerPoint: 'skipped',
      localAI: 'skipped'
    }
  }
}
