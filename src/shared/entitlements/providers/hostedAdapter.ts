import {
  ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
  EntitlementProviderError,
  type EntitlementProvider,
  type EntitlementProviderRequest,
  type EntitlementSnapshotEnvelope
} from '../types'

export interface HostedEntitlementTransportResponse {
  status: number
  body: unknown
}

export interface HostedEntitlementTransport {
  fetch(
    path: string,
    init: { signal: AbortSignal; body: unknown }
  ): Promise<HostedEntitlementTransportResponse>
}

export interface HostedEntitlementAdapterOptions {
  /** Absolute or relative base; null means no production issuer configured. */
  baseUrl: string | null
  timeoutMs?: number
  maxRetries?: number
  /** Initial backoff in ms; doubles each retry. */
  initialBackoffMs?: number
  transport?: HostedEntitlementTransport | null
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new EntitlementProviderError('cancelled', 'Sleep cancelled'))
      return
    }
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(t)
      reject(new EntitlementProviderError('cancelled', 'Sleep cancelled'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function isEnvelope(body: unknown): body is EntitlementSnapshotEnvelope {
  if (!body || typeof body !== 'object') return false
  const o = body as Record<string, unknown>
  return typeof o.formatVersion === 'number' && Array.isArray(o.grants) && !!o.product
}

/**
 * Hosted entitlement adapter — contract only (no production licensing endpoint).
 * Supports timeout, retry/backoff, cancellation, and envelope version negotiation.
 */
export class HostedEntitlementProviderAdapter implements EntitlementProvider {
  readonly kind = 'hosted' as const
  private readonly baseUrl: string | null
  private readonly timeoutMs: number
  private readonly maxRetries: number
  private readonly initialBackoffMs: number
  private readonly transport: HostedEntitlementTransport | null
  private readonly sleep: (ms: number, signal: AbortSignal) => Promise<void>

  constructor(options: HostedEntitlementAdapterOptions) {
    this.baseUrl = options.baseUrl
    this.timeoutMs = options.timeoutMs ?? 8_000
    this.maxRetries = options.maxRetries ?? 2
    this.initialBackoffMs = options.initialBackoffMs ?? 250
    this.transport = options.transport ?? null
    this.sleep = options.sleep ?? defaultSleep
  }

  async fetch(request: EntitlementProviderRequest): Promise<EntitlementSnapshotEnvelope> {
    if (!this.baseUrl || !this.transport) {
      throw new EntitlementProviderError(
        'provider_unavailable',
        'Hosted entitlement issuer is not configured'
      )
    }

    let attempt = 0
    let backoff = this.initialBackoffMs

    while (true) {
      if (request.signal.aborted) {
        throw new EntitlementProviderError('cancelled', 'Hosted entitlement fetch cancelled')
      }

      const attemptController = new AbortController()
      const onParentAbort = (): void => attemptController.abort()
      request.signal.addEventListener('abort', onParentAbort)
      const timer = setTimeout(() => attemptController.abort(), this.timeoutMs)

      try {
        const response = await this.transport.fetch(`${this.baseUrl}/entitlements/snapshot`, {
          signal: attemptController.signal,
          body: {
            formatVersion: ENTITLEMENT_ENVELOPE_FORMAT_VERSION,
            context: request.context,
            clientVersion: request.clientVersion,
            resolveGeneration: request.resolveGeneration
          }
        })

        if (response.status === 409) {
          throw new EntitlementProviderError(
            'unsupported_version',
            'Hosted issuer rejected entitlement envelope version'
          )
        }
        if (response.status === 422) {
          throw new EntitlementProviderError(
            'schema_mismatch',
            'Hosted issuer reported schema mismatch'
          )
        }
        if (response.status >= 500) {
          throw new EntitlementProviderError('network', `Hosted issuer HTTP ${response.status}`)
        }
        if (response.status >= 400) {
          throw new EntitlementProviderError(
            'provider_unavailable',
            `Hosted issuer HTTP ${response.status}`
          )
        }
        if (!isEnvelope(response.body)) {
          throw new EntitlementProviderError(
            'schema_mismatch',
            'Hosted issuer returned an invalid entitlement envelope'
          )
        }
        if (response.body.formatVersion > ENTITLEMENT_ENVELOPE_FORMAT_VERSION) {
          throw new EntitlementProviderError(
            'unsupported_version',
            `Unsupported entitlement envelope version ${response.body.formatVersion}`
          )
        }
        return {
          ...response.body,
          providerKind: 'hosted',
          subject: { ...request.context }
        }
      } catch (err) {
        if (err instanceof EntitlementProviderError) {
          if (
            err.code === 'cancelled' ||
            err.code === 'unsupported_version' ||
            err.code === 'schema_mismatch' ||
            err.code === 'provider_unavailable'
          ) {
            throw err
          }
          if (attempt >= this.maxRetries) throw err
        } else if (attemptController.signal.aborted && !request.signal.aborted) {
          if (attempt >= this.maxRetries) {
            throw new EntitlementProviderError('timeout', 'Hosted entitlement request timed out')
          }
        } else if (request.signal.aborted) {
          throw new EntitlementProviderError('cancelled', 'Hosted entitlement fetch cancelled')
        } else if (attempt >= this.maxRetries) {
          throw new EntitlementProviderError(
            'network',
            err instanceof Error ? err.message : 'Hosted entitlement network error'
          )
        }

        attempt += 1
        await this.sleep(backoff, request.signal)
        backoff *= 2
      } finally {
        clearTimeout(timer)
        request.signal.removeEventListener('abort', onParentAbort)
      }
    }
  }
}
