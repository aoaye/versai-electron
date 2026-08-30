import { useCallback, useMemo } from 'react'
import {
  createBlankDisplayTemplate,
  deleteDisplayTemplateWithReplacement,
  duplicateBuiltinForEdit,
  duplicateDisplayTemplate,
  exportDisplayTemplateJson,
  importDisplayTemplateJson,
  setAssignmentDefault,
  setAssignmentOverride,
  setPaginationAuthority,
  type DisplayContentType,
  type DisplayOutputId,
  type DisplayTemplate,
  type DisplayTemplateAssignments
} from '../../../shared/displayTemplates'
import { useSettingsStore } from '../stores/settingsStore'

export interface UseDisplayTemplatesApi {
  templates: DisplayTemplate[]
  assignments: DisplayTemplateAssignments
  createBlank: (seed?: string) => Promise<DisplayTemplate>
  duplicate: (templateId: string, seed?: string) => Promise<DisplayTemplate | undefined>
  duplicateBuiltin: (builtinId: string, seed?: string) => Promise<DisplayTemplate | undefined>
  rename: (templateId: string, name: string) => Promise<boolean>
  saveTemplate: (template: DisplayTemplate) => Promise<void>
  deleteWithReplacement: (templateId: string, replacementId: string) => Promise<void>
  importJson: (raw: string, seed?: string) => Promise<DisplayTemplate>
  exportJson: (templateId: string) => string | null
  setDefaultAssignment: (contentType: DisplayContentType, templateId: string) => Promise<void>
  setOutputOverride: (
    contentType: DisplayContentType,
    outputId: DisplayOutputId,
    templateId: string | null
  ) => Promise<void>
  setPaginationAuthorityOutput: (authority: DisplayOutputId) => Promise<void>
}

/**
 * Settings-backed display template library. Live compositor reads settings only after Save.
 * Core Free — no paid capability gates.
 */
export function useDisplayTemplates(): UseDisplayTemplatesApi {
  const templates = useSettingsStore((s) => s.displayTemplates)
  const assignments = useSettingsStore((s) => s.displayTemplateAssignments)
  const updateSettings = useSettingsStore((s) => s.updateSettings)

  const persist = useCallback(
    async (nextTemplates: DisplayTemplate[], nextAssignments?: DisplayTemplateAssignments) => {
      await updateSettings({
        displayTemplates: nextTemplates,
        ...(nextAssignments ? { displayTemplateAssignments: nextAssignments } : {})
      })
    },
    [updateSettings]
  )

  const createBlank = useCallback(
    async (seed?: string): Promise<DisplayTemplate> => {
      const created = createBlankDisplayTemplate(seed)
      await persist([...templates, created])
      return created
    },
    [persist, templates]
  )

  const duplicate = useCallback(
    async (templateId: string, seed?: string): Promise<DisplayTemplate | undefined> => {
      const source = templates.find((template) => template.id === templateId)
      if (!source) return undefined
      const copy = duplicateDisplayTemplate(source, seed)
      await persist([...templates, copy])
      return copy
    },
    [persist, templates]
  )

  const duplicateBuiltin = useCallback(
    async (builtinId: string, seed?: string): Promise<DisplayTemplate | undefined> => {
      const copy = duplicateBuiltinForEdit(builtinId, seed)
      if (!copy) return undefined
      await persist([...templates, copy])
      return copy
    },
    [persist, templates]
  )

  const rename = useCallback(
    async (templateId: string, name: string): Promise<boolean> => {
      const index = templates.findIndex((template) => template.id === templateId)
      if (index < 0) return false
      const current = templates[index]!
      if (current.isBuiltIn) return false
      const next = [...templates]
      next[index] = {
        ...current,
        name: name.trim() || current.name,
        revision: current.revision + 1
      }
      await persist(next)
      return true
    },
    [persist, templates]
  )

  const saveTemplate = useCallback(
    async (template: DisplayTemplate): Promise<void> => {
      if (template.isBuiltIn) {
        throw new Error('Built-in templates require duplicate before edit')
      }
      const index = templates.findIndex((candidate) => candidate.id === template.id)
      const next = [...templates]
      if (index >= 0) {
        next[index] = template
      } else {
        next.push(template)
      }
      await persist(next)
    },
    [persist, templates]
  )

  const deleteWithReplacement = useCallback(
    async (templateId: string, replacementId: string): Promise<void> => {
      const result = deleteDisplayTemplateWithReplacement(
        templates,
        assignments,
        templateId,
        replacementId
      )
      await persist(result.templates, result.assignments)
    },
    [assignments, persist, templates]
  )

  const importJson = useCallback(
    async (raw: string, seed?: string): Promise<DisplayTemplate> => {
      const result = importDisplayTemplateJson(raw, seed)
      if (!result.ok) throw new Error(result.message)
      await persist([...templates, result.template])
      return result.template
    },
    [persist, templates]
  )

  const exportJson = useCallback(
    (templateId: string): string | null => {
      const template = templates.find((candidate) => candidate.id === templateId)
      if (!template) return null
      return exportDisplayTemplateJson(template)
    },
    [templates]
  )

  const setDefaultAssignment = useCallback(
    async (contentType: DisplayContentType, templateId: string): Promise<void> => {
      await updateSettings({
        displayTemplateAssignments: setAssignmentDefault(assignments, contentType, templateId)
      })
    },
    [assignments, updateSettings]
  )

  const setOutputOverride = useCallback(
    async (
      contentType: DisplayContentType,
      outputId: DisplayOutputId,
      templateId: string | null
    ): Promise<void> => {
      await updateSettings({
        displayTemplateAssignments: setAssignmentOverride(
          assignments,
          contentType,
          outputId,
          templateId
        )
      })
    },
    [assignments, updateSettings]
  )

  const setPaginationAuthorityOutput = useCallback(
    async (authority: DisplayOutputId): Promise<void> => {
      await updateSettings({
        displayTemplateAssignments: setPaginationAuthority(assignments, authority)
      })
    },
    [assignments, updateSettings]
  )

  return useMemo(
    () => ({
      templates,
      assignments,
      createBlank,
      duplicate,
      duplicateBuiltin,
      rename,
      saveTemplate,
      deleteWithReplacement,
      importJson,
      exportJson,
      setDefaultAssignment,
      setOutputOverride,
      setPaginationAuthorityOutput
    }),
    [
      templates,
      assignments,
      createBlank,
      duplicate,
      duplicateBuiltin,
      rename,
      saveTemplate,
      deleteWithReplacement,
      importJson,
      exportJson,
      setDefaultAssignment,
      setOutputOverride,
      setPaginationAuthorityOutput
    ]
  )
}
