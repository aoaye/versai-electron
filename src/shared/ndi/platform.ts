/**
 * Platforms that passed VRS-178 for production NDI enablement.
 * Windows/macOS remain DEFER until harness PASS on those runners.
 */
export function isNdiPlatformSupported(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): boolean {
  return platform === 'linux' && (arch === 'x64' || arch === 'x86_64')
}
