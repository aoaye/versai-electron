import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ServiceUnderstandingFixtureBundle } from './types'
import { FixtureValidationError, parseFixtureBundle } from './validateFixture'

/**
 * Absolute path prefixes that are treated as the checked-in CI corpus location.
 * Local consented datasets must not live under these paths.
 */
export const CI_FIXTURE_PATH_MARKERS = [
  'scripts/service-understanding-benchmark/fixtures',
  'service-understanding-benchmark/fixtures'
] as const

export function isCiFixturePath(fixturePath: string): boolean {
  const normalized = resolve(fixturePath).replace(/\\/g, '/')
  return CI_FIXTURE_PATH_MARKERS.some((marker) => normalized.includes(marker))
}

export interface LoadLocalConsentedFixtureOptions {
  /**
   * Required. Local consented corpora are refused unless the caller opts in.
   * The default CI path must never set this.
   */
  allowLocalConsented: true
  /**
   * When true (default), refuse paths that resolve under the checked-in fixtures dir.
   */
  refuseCiFixturePath?: boolean
}

/**
 * Load and validate a local evaluation corpus with consent/provenance gates.
 * Requires `allowLocalConsented: true` and a `local_consented` (or other) envelope
 * that already passes Zod consent-field rules.
 */
export function loadLocalConsentedFixture(
  fixturePath: string,
  options: LoadLocalConsentedFixtureOptions
): ServiceUnderstandingFixtureBundle {
  if (!options.allowLocalConsented) {
    throw new FixtureValidationError('loadLocalConsentedFixture requires allowLocalConsented: true')
  }
  const refuseCi = options.refuseCiFixturePath !== false
  if (refuseCi && isCiFixturePath(fixturePath)) {
    throw new FixtureValidationError(
      `Refusing local_consented load from CI fixture path: ${fixturePath}`
    )
  }

  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(fixturePath, 'utf8'))
  } catch (error) {
    throw new FixtureValidationError(
      `Failed to read local fixture ${fixturePath}: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  return parseFixtureBundle(raw, { allowLocalConsented: true })
}

/**
 * Validate an in-memory local corpus. Same consent gate as file load.
 */
export function validateLocalConsentedFixture(
  raw: unknown,
  options: { allowLocalConsented: true }
): ServiceUnderstandingFixtureBundle {
  if (!options.allowLocalConsented) {
    throw new FixtureValidationError(
      'validateLocalConsentedFixture requires allowLocalConsented: true'
    )
  }
  return parseFixtureBundle(raw, { allowLocalConsented: true })
}
