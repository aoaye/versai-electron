/**
 * Platforms with documented sustained Art-Net/sACN harness results (VRS-235).
 * Others may configure profiles and use loopback; non-loopback UDP is denied until listed.
 *
 * Sustained NIC matrix is outstanding — do not claim production send on any platform yet.
 * See docs/local-control/lighting-verification.md.
 */
export function isLightingPlatformProductionClaimed(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): boolean {
  // Keep signature aligned with NDI platform helper for future sustained-matrix rows.
  void platform
  void arch
  return false
}
