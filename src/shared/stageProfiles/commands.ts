import type { StageProfile, StageProfileBackground, StageWidget } from './types'

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export type StageProfileMetaPatch = Partial<{
  name: string
  background: StageProfileBackground
  safeArea: StageProfile['safeArea']
  referenceWidth: number
  referenceHeight: number
}>

export type StageWidgetPatch = Partial<Omit<StageWidget, 'id'>>

export type StageProfileCommand =
  | { type: 'replace'; profile: StageProfile }
  | { type: 'patchMeta'; fields: StageProfileMetaPatch }
  | { type: 'upsertWidget'; widget: StageWidget }
  | { type: 'removeWidget'; widgetId: string }
  | { type: 'patchWidget'; widgetId: string; fields: StageWidgetPatch }
  | { type: 'reorderWidgets'; widgetIds: string[] }
  | { type: 'compound'; commands: StageProfileCommand[] }

function bumpRevision(profile: StageProfile): StageProfile {
  return { ...profile, revision: profile.revision + 1 }
}

export function applyStageProfileCommand(
  profile: StageProfile,
  command: StageProfileCommand
): StageProfile {
  switch (command.type) {
    case 'replace':
      return cloneJson(command.profile)
    case 'patchMeta':
      return bumpRevision({ ...profile, ...command.fields })
    case 'upsertWidget': {
      const index = profile.widgets.findIndex((w) => w.id === command.widget.id)
      const widgets = [...profile.widgets]
      if (index >= 0) widgets[index] = cloneJson(command.widget)
      else widgets.push(cloneJson(command.widget))
      return bumpRevision({ ...profile, widgets })
    }
    case 'removeWidget': {
      const widgets = profile.widgets.filter((w) => w.id !== command.widgetId)
      if (widgets.length === profile.widgets.length) return profile
      return bumpRevision({ ...profile, widgets })
    }
    case 'patchWidget': {
      const index = profile.widgets.findIndex((w) => w.id === command.widgetId)
      if (index < 0) return profile
      const widgets = [...profile.widgets]
      widgets[index] = { ...widgets[index], ...command.fields }
      return bumpRevision({ ...profile, widgets })
    }
    case 'reorderWidgets': {
      const byId = new Map(profile.widgets.map((w) => [w.id, w]))
      const widgets: StageWidget[] = []
      for (const id of command.widgetIds) {
        const w = byId.get(id)
        if (w) {
          widgets.push(w)
          byId.delete(id)
        }
      }
      for (const w of byId.values()) widgets.push(w)
      return bumpRevision({ ...profile, widgets })
    }
    case 'compound': {
      return command.commands.reduce((acc, cmd) => applyStageProfileCommand(acc, cmd), profile)
    }
    default: {
      const _exhaustive: never = command
      return _exhaustive
    }
  }
}

export function invertStageProfileCommand(
  before: StageProfile,
  command: StageProfileCommand
): StageProfileCommand {
  switch (command.type) {
    case 'replace':
      return { type: 'replace', profile: cloneJson(before) }
    case 'patchMeta': {
      const fields: StageProfileMetaPatch = {}
      for (const key of Object.keys(command.fields) as (keyof StageProfileMetaPatch)[]) {
        ;(fields as Record<string, unknown>)[key] = before[key as keyof StageProfile]
      }
      return { type: 'patchMeta', fields }
    }
    case 'upsertWidget': {
      const existing = before.widgets.find((w) => w.id === command.widget.id)
      if (existing) return { type: 'upsertWidget', widget: cloneJson(existing) }
      return { type: 'removeWidget', widgetId: command.widget.id }
    }
    case 'removeWidget': {
      const existing = before.widgets.find((w) => w.id === command.widgetId)
      if (!existing) return { type: 'compound', commands: [] }
      return { type: 'upsertWidget', widget: cloneJson(existing) }
    }
    case 'patchWidget': {
      const existing = before.widgets.find((w) => w.id === command.widgetId)
      if (!existing) return { type: 'compound', commands: [] }
      const fields: StageWidgetPatch = {}
      for (const key of Object.keys(command.fields) as (keyof StageWidgetPatch)[]) {
        ;(fields as Record<string, unknown>)[key] = existing[key]
      }
      return { type: 'patchWidget', widgetId: command.widgetId, fields }
    }
    case 'reorderWidgets':
      return { type: 'reorderWidgets', widgetIds: before.widgets.map((w) => w.id) }
    case 'compound':
      return {
        type: 'compound',
        commands: [...command.commands]
          .reverse()
          .map((cmd) => invertStageProfileCommand(before, cmd))
      }
    default: {
      const _exhaustive: never = command
      return _exhaustive
    }
  }
}
