/**
 * Licensing / SDK edition decisions for VRS-178 (consumed by VRS-179).
 * Keep this in sync with docs/tickets/logs/vrs-178-log.md.
 */
export const NDI_SDK_DECISIONS = {
  edition: 'base' as const,
  advancedRequiredForLaunch: false,
  rationale:
    'Launch NDI scope is High Bandwidth SDR send with BGRA alpha and PCM audio. Base SDK covers send/find/recv for the spike and VRS-179 profiles. Advanced SDK is deferred unless a documented launch requirement appears.',
  redistribution:
    'Prefer dynamic loading / redistributable runtime (NDI_RUNTIME_DIR_V6 / packaged redist). Include attribution and keep runtime versions current per NDI Software Distribution docs.',
  attribution:
    'Show NDI trademark/attribution in About or Output docs when production NDI ships (VRS-179).',
  codecLicensing: 'No HX/HEVC path in v1 launch scope — HB SDR only.'
}
