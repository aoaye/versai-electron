import { cloneJson } from './clone'
import type {
  DisplayTemplate,
  DisplayTemplateBackground,
  DisplayTemplateRegion,
  DisplayTemplateSplitRules,
  DisplayTemplateVariant,
  TemplateEdges
} from './types'
import { clearRegionOverride, patchRegionForAspect } from './variants'

export type DisplayTemplateMetaPatch = Partial<{
  name: string
  background: DisplayTemplateBackground
  safeArea: TemplateEdges
  aspectPolicy: DisplayTemplate['aspectPolicy']
  splitRules: DisplayTemplateSplitRules
  referenceWidth: number
  referenceHeight: number
}>

export type DisplayTemplateRegionPatch = Partial<Omit<DisplayTemplateRegion, 'id'>>

export type DisplayTemplateCommand =
  | { type: 'replace'; template: DisplayTemplate }
  | { type: 'patchMeta'; fields: DisplayTemplateMetaPatch }
  | { type: 'upsertRegion'; region: DisplayTemplateRegion }
  | { type: 'removeRegion'; regionId: string }
  | { type: 'reorderRegions'; regionIds: string[] }
  | { type: 'patchRegion'; regionId: string; fields: DisplayTemplateRegionPatch }
  | { type: 'upsertVariant'; variant: DisplayTemplateVariant }
  | { type: 'removeVariant'; variantId: string }
  | {
      type: 'patchVariantRegion'
      variantId: string
      regionId: string
      fields: DisplayTemplateRegionPatch
    }
  | {
      type: 'clearVariantRegionOverride'
      variantId: string
      regionId: string
      keys?: (keyof Omit<DisplayTemplateRegion, 'id'>)[]
    }
  | { type: 'compound'; commands: DisplayTemplateCommand[] }

function bumpRevision(template: DisplayTemplate): DisplayTemplate {
  return { ...template, revision: template.revision + 1 }
}

function findRegionIndex(template: DisplayTemplate, regionId: string): number {
  return template.regions.findIndex((region) => region.id === regionId)
}

export function applyDisplayTemplateCommand(
  template: DisplayTemplate,
  command: DisplayTemplateCommand
): DisplayTemplate {
  switch (command.type) {
    case 'replace':
      return cloneJson(command.template)
    case 'patchMeta': {
      const next = { ...template, ...command.fields }
      return bumpRevision(next)
    }
    case 'upsertRegion': {
      const index = findRegionIndex(template, command.region.id)
      const regions = [...template.regions]
      if (index >= 0) {
        regions[index] = cloneJson(command.region)
      } else {
        regions.push(cloneJson(command.region))
      }
      return bumpRevision({ ...template, regions })
    }
    case 'removeRegion': {
      const regions = template.regions.filter((region) => region.id !== command.regionId)
      if (regions.length === template.regions.length) return template
      return bumpRevision({ ...template, regions })
    }
    case 'reorderRegions': {
      const byId = new Map(template.regions.map((region) => [region.id, region]))
      const regions: DisplayTemplateRegion[] = []
      for (const id of command.regionIds) {
        const region = byId.get(id)
        if (region) {
          regions.push(region)
          byId.delete(id)
        }
      }
      for (const region of byId.values()) {
        regions.push(region)
      }
      return bumpRevision({ ...template, regions })
    }
    case 'patchRegion': {
      const index = findRegionIndex(template, command.regionId)
      if (index < 0) return template
      const current = template.regions[index]!
      const regions = [...template.regions]
      regions[index] = { ...current, ...cloneJson(command.fields) }
      return bumpRevision({ ...template, regions })
    }
    case 'upsertVariant': {
      const variants = [...(template.variants ?? [])]
      const index = variants.findIndex((variant) => variant.id === command.variant.id)
      if (index >= 0) {
        variants[index] = cloneJson(command.variant)
      } else {
        variants.push(cloneJson(command.variant))
      }
      return bumpRevision({ ...template, variants })
    }
    case 'removeVariant': {
      const variants = (template.variants ?? []).filter(
        (variant) => variant.id !== command.variantId
      )
      if (variants.length === (template.variants ?? []).length) return template
      return bumpRevision({
        ...template,
        variants: variants.length > 0 ? variants : undefined
      })
    }
    case 'patchVariantRegion': {
      return patchRegionForAspect(template, command.variantId, command.regionId, command.fields)
    }
    case 'clearVariantRegionOverride': {
      return clearRegionOverride(template, command.variantId, command.regionId, command.keys)
    }
    case 'compound': {
      return command.commands.reduce(applyDisplayTemplateCommand, template)
    }
    default: {
      const _exhaustive: never = command
      return _exhaustive
    }
  }
}

export function invertDisplayTemplateCommand(
  command: DisplayTemplateCommand,
  before: DisplayTemplate
): DisplayTemplateCommand {
  switch (command.type) {
    case 'replace':
      return { type: 'replace', template: cloneJson(before) }
    case 'patchMeta': {
      const fields: DisplayTemplateMetaPatch = {}
      for (const key of Object.keys(command.fields) as (keyof DisplayTemplateMetaPatch)[]) {
        if (command.fields[key] === undefined) continue
        ;(fields as Record<string, unknown>)[key] = cloneJson(before[key])
      }
      return { type: 'patchMeta', fields }
    }
    case 'upsertRegion': {
      const existing = before.regions.find((region) => region.id === command.region.id)
      if (existing) {
        return { type: 'upsertRegion', region: cloneJson(existing) }
      }
      return { type: 'removeRegion', regionId: command.region.id }
    }
    case 'removeRegion': {
      const existing = before.regions.find((region) => region.id === command.regionId)
      if (!existing) return { type: 'compound', commands: [] }
      return { type: 'upsertRegion', region: cloneJson(existing) }
    }
    case 'reorderRegions':
      return { type: 'reorderRegions', regionIds: before.regions.map((region) => region.id) }
    case 'patchRegion': {
      const existing = before.regions.find((region) => region.id === command.regionId)
      if (!existing) return { type: 'compound', commands: [] }
      const fields: DisplayTemplateRegionPatch = {}
      for (const key of Object.keys(command.fields) as (keyof DisplayTemplateRegionPatch)[]) {
        if (command.fields[key] === undefined) continue
        ;(fields as Record<string, unknown>)[key] = cloneJson(existing[key])
      }
      return { type: 'patchRegion', regionId: command.regionId, fields }
    }
    case 'upsertVariant': {
      const existing = (before.variants ?? []).find((variant) => variant.id === command.variant.id)
      if (existing) {
        return { type: 'upsertVariant', variant: cloneJson(existing) }
      }
      return { type: 'removeVariant', variantId: command.variant.id }
    }
    case 'removeVariant': {
      const existing = (before.variants ?? []).find((variant) => variant.id === command.variantId)
      if (!existing) return { type: 'compound', commands: [] }
      return { type: 'upsertVariant', variant: cloneJson(existing) }
    }
    case 'patchVariantRegion': {
      const variant = (before.variants ?? []).find((entry) => entry.id === command.variantId)
      const existing = variant?.regionOverrides?.find((entry) => entry.id === command.regionId)
      if (!existing) {
        return {
          type: 'clearVariantRegionOverride',
          variantId: command.variantId,
          regionId: command.regionId
        }
      }
      const fields: DisplayTemplateRegionPatch = {}
      for (const key of Object.keys(command.fields) as (keyof DisplayTemplateRegionPatch)[]) {
        if (command.fields[key] === undefined) continue
        ;(fields as Record<string, unknown>)[key] = cloneJson(existing[key])
      }
      return {
        type: 'patchVariantRegion',
        variantId: command.variantId,
        regionId: command.regionId,
        fields
      }
    }
    case 'clearVariantRegionOverride': {
      const variant = (before.variants ?? []).find((entry) => entry.id === command.variantId)
      const existing = variant?.regionOverrides?.find((entry) => entry.id === command.regionId)
      if (!existing) return { type: 'compound', commands: [] }
      return {
        type: 'patchVariantRegion',
        variantId: command.variantId,
        regionId: command.regionId,
        fields: cloneJson(existing)
      }
    }
    case 'compound': {
      const inverted: DisplayTemplateCommand[] = []
      let cursor = before
      for (const nested of command.commands) {
        inverted.unshift(invertDisplayTemplateCommand(nested, cursor))
        cursor = applyDisplayTemplateCommand(cursor, nested)
      }
      return { type: 'compound', commands: inverted }
    }
    default: {
      const _exhaustive: never = command
      return _exhaustive
    }
  }
}
