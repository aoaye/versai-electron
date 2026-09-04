import {
  buildV1ProductionCommands,
  buildV1ProductionEvents,
  buildV1ProductionQueries
} from './commands'
import {
  PRODUCTION_CONTROL_REGISTRY_VERSION,
  type ProductionCommandDefinition,
  type ProductionControlRegistry,
  type ProductionEventDefinition,
  type ProductionQueryDefinition
} from './types'

export function buildProductionControlRegistry(
  overrides?: Partial<ProductionControlRegistry>
): ProductionControlRegistry {
  return {
    version: PRODUCTION_CONTROL_REGISTRY_VERSION,
    label: overrides?.label ?? 'versai-production-control-v1',
    commands: overrides?.commands ?? buildV1ProductionCommands(),
    queries: overrides?.queries ?? buildV1ProductionQueries(),
    events: overrides?.events ?? buildV1ProductionEvents()
  }
}

export function getProductionCommand(
  registry: ProductionControlRegistry,
  commandId: string
): ProductionCommandDefinition | null {
  return registry.commands.find((command) => command.id === commandId) ?? null
}

export function getProductionQuery(
  registry: ProductionControlRegistry,
  queryId: string
): ProductionQueryDefinition | null {
  return registry.queries.find((query) => query.id === queryId) ?? null
}

export function getProductionEvent(
  registry: ProductionControlRegistry,
  eventId: string
): ProductionEventDefinition | null {
  return registry.events.find((event) => event.id === eventId) ?? null
}

export function listProductionCommandIds(registry: ProductionControlRegistry): readonly string[] {
  return registry.commands.map((command) => command.id)
}

export function assertRegistryInvariants(registry: ProductionControlRegistry): void {
  if (registry.version !== PRODUCTION_CONTROL_REGISTRY_VERSION) {
    throw new Error(`Unexpected production control registry version: ${registry.version}`)
  }
  const commandIds = new Set<string>()
  for (const command of registry.commands) {
    if (commandIds.has(command.id)) {
      throw new Error(`Duplicate production command id: ${command.id}`)
    }
    commandIds.add(command.id)
    if (!command.capabilityKey) {
      throw new Error(`Command ${command.id} must declare a capabilityKey`)
    }
    if (command.idempotency === 'required' && command.repeatable) {
      throw new Error(`Command ${command.id} cannot be both idempotency=required and repeatable`)
    }
  }
  for (const event of registry.events) {
    if (event.derivedFromState !== true) {
      throw new Error(`Event ${event.id} must be derivedFromState`)
    }
  }
}
