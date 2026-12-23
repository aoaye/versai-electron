import { execFileSync } from 'node:child_process'
import { ffprobeModulePath } from '../../src/media/mediaToolPaths'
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
    join(root, ffprobeModulePath(platform, arch))
  ]
}
// Qualification only. lipo is provided by the Mac builder, never required at runtime.
export function verifyMacToolArchitectures(
  paths: string[],
  platform: NodeJS.Platform,
  arch: string,
  run: (tool: string, args: string[]) => void = (tool, args) => {
    execFileSync(tool, args, { timeout: 15000 })
  }
): void {
  if (platform !== 'darwin') return
  if (arch !== 'arm64' && arch !== 'x64') throw Error('Unsupported Mac architecture')
  for (const path of paths)
    run('/usr/bin/lipo', [path, '-verify_arch', arch === 'x64' ? 'x86_64' : arch])
}

export const phases = [
  'package',
  'launch',
  'media',
  'tools',
  'workspace',
  'fallback',
  'captions',
  'plan',
  'quit',
  'restart',
  'persistence',
  'exit',
  'cleanup'
] as const
export type Phase = (typeof phases)[number]
export const artifacts = ['directory', 'deb-extracted', 'deb', 'nsis', 'app-bundle'] as const
export type Artifact = (typeof artifacts)[number]
export function installedExecutable(artifact: Artifact): string {
  switch (artifact) {
    case 'directory':
      return executable(process.platform, process.arch)
    case 'deb-extracted':
      return resolve('dist/deb-install/opt/VersAI/versai-electron')
    case 'deb':
      return '/opt/VersAI/versai-electron'
    case 'nsis':
      return resolve('dist/installed/VersAI.exe')
    case 'app-bundle':
      return resolve('dist/installed/VersAI.app/Contents/MacOS/VersAI')
  }
}
export function report(phase: Phase | null, artifact: Artifact = 'directory'): object {
  return {
    os: process.platform,
    arch: process.arch,
    artifact,
    failedPhase: phase,
    automatedInstall:
      artifact === 'directory' || artifact === 'deb-extracted'
        ? 'skipped'
        : phase === 'package'
          ? 'unverified'
          : 'passed',
    action: phase
      ? 'Check the ' + phase + ' step in the packaged desktop workflow.'
      : 'Complete the separate hardware checklist.',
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
