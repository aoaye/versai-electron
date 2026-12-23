/** ffprobe-static 3.1.0 labels an Intel-only binary as darwin/arm64. */
export function ffprobeModulePath(platform: NodeJS.Platform, arch: string): string {
  if (platform === 'darwin' && arch === 'arm64') return '@ffprobe-installer/darwin-arm64/ffprobe'
  return `ffprobe-static/bin/${platform}/${arch}/ffprobe${platform === 'win32' ? '.exe' : ''}`
}

export function normalizeUnpackedAsarPath(binPath: string | null | undefined): string | null {
  if (!binPath || !binPath.trim()) return null
  return binPath.replace(/([/\\])app\.asar([/\\])/, '$1app.asar.unpacked$2')
}

/** Missing optional packages must not prevent startup or fall back to a tool on PATH. */
export function bundledFFprobe(resolve: (name: string) => string): string {
  try {
    return (
      normalizeUnpackedAsarPath(resolve(ffprobeModulePath(process.platform, process.arch))) ?? ''
    )
  } catch {
    return ''
  }
}
