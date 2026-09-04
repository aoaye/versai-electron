import { PRODUCTION_CONTROL_REGISTRY_VERSION } from '../productionControl/types'
import {
  LOCAL_CONTROL_PROTOCOL_VERSION,
  LOCAL_CONTROL_SUPPORTED_PROTOCOL_VERSIONS
} from './protocolVersion'
import { localControlBindHost, type LocalControlSettings } from './settings'
import type {
  LocalControlAuthMode,
  LocalControlDiscoveryDocument,
  LocalControlHealthReport,
  LocalControlReadiness
} from './types'

export function buildLocalControlDiscovery(
  settings: LocalControlSettings
): LocalControlDiscoveryDocument {
  void settings
  return {
    service: 'versai-local-control',
    protocolVersions: [...LOCAL_CONTROL_SUPPORTED_PROTOCOL_VERSIONS],
    registryVersion: PRODUCTION_CONTROL_REGISTRY_VERSION,
    wsPath: '/ws',
    features: ['commands', 'queries', 'subscriptions', 'pairing']
  }
}

export function buildLocalControlHealth(input: {
  settings: LocalControlSettings
  listening: boolean
  activeConnections: number
  auth: LocalControlAuthMode
  command: LocalControlReadiness
  output: LocalControlReadiness
  entitlement: LocalControlReadiness
  process?: 'healthy' | 'stopping'
}): LocalControlHealthReport {
  const host = localControlBindHost(input.settings.bindMode)
  return {
    ok: input.process !== 'stopping',
    process: input.process ?? 'healthy',
    protocolVersions: [...LOCAL_CONTROL_SUPPORTED_PROTOCOL_VERSIONS],
    registryVersion: PRODUCTION_CONTROL_REGISTRY_VERSION,
    bindMode: input.settings.bindMode,
    enabled: input.settings.enabled,
    listening: input.listening,
    host,
    port: input.settings.port,
    auth: input.auth,
    command: input.command,
    output: input.output,
    entitlement: input.entitlement,
    activeConnections: input.activeConnections
  }
}

export function negotiateProtocolVersion(supported: readonly number[]): number | null {
  if (supported.includes(LOCAL_CONTROL_PROTOCOL_VERSION)) {
    return LOCAL_CONTROL_PROTOCOL_VERSION
  }
  return null
}
