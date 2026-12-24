import { interruptCleanup } from '../../structuredGeneration/cleanupJob'
import { CLEANUP_MODEL_ID } from '../../structuredGeneration/modelManifest'
import { getMainWindow } from '../../windowManager'
import { ipcMain } from 'electron'
import { z } from 'zod'
import { anomalyCandidatesSchema } from '../../structuredGeneration/inputParser'
import { STRUCTURED_TASK_IDS } from '../../../shared/structuredGeneration/taskRegistry'
import type { InferencePriority } from '../../../shared/structuredGeneration/types'
import { wrapHandler } from '../wrapHandler'
import {
  activateStructuredGenerationModel,
  cancelStructuredGenerationRun,
  getStructuredGenerationEngine,
  installStructuredGenerationModel,
  listStructuredGenerationModels,
  preemptStructuredGenerationAuthoring,
  runStructuredGenerationTask,
  setStructuredGenerationServiceRunActive
} from '../../structuredGeneration/driver'

const taskIdSchema = z.enum(
  STRUCTURED_TASK_IDS as unknown as [
    (typeof STRUCTURED_TASK_IDS)[number],
    ...(typeof STRUCTURED_TASK_IDS)[number][]
  ]
)

const sourceAtomSchema = z.object({
  id: z.string().min(1),
  text: z.string()
})

const taskInputSchema = z.object({
  document: z.object({
    hash: z.string().optional(),
    atoms: z.array(sourceAtomSchema).min(1)
  }),
  glossary: z.string().max(700).optional(),
  allowedTaxonomyIds: z.array(z.string().min(1)).optional(),
  ambiguousCandidates: anomalyCandidatesSchema.optional()
})

const prioritySchema = z.enum(['background', 'interactive', 'live-advisory'])

const runSchema = z.tuple([
  z.object({
    taskId: taskIdSchema,
    input: taskInputSchema,
    priority: prioritySchema.optional()
  })
])

const cancelSchema = z.tuple([z.string().min(1)])
const modelIdSchema = z.tuple([z.string().min(1)])

export function registerStructuredGenerationHandlers(): void {
  ipcMain.handle(
    'structuredGeneration:run',
    wrapHandler(
      async (payload: {
        taskId: z.infer<typeof taskIdSchema>
        input: z.infer<typeof taskInputSchema>
        priority?: InferencePriority
      }) =>
        runStructuredGenerationTask(
          payload.taskId,
          payload.input,
          payload.priority ?? 'interactive'
        ),
      runSchema
    )
  )

  ipcMain.handle(
    'structuredGeneration:cancel',
    wrapHandler(
      async (runId: string) => ({ cancelled: cancelStructuredGenerationRun(runId) }),
      cancelSchema
    )
  )

  ipcMain.handle(
    'structuredGeneration:getStatus',
    wrapHandler(async () => (await getStructuredGenerationEngine()).getStatus())
  )

  ipcMain.handle(
    'structuredGeneration:listModels',
    wrapHandler(async () => listStructuredGenerationModels())
  )

  ipcMain.handle('structuredGeneration:installModel', async (event, ...args: unknown[]) => {
    if (args[0] === CLEANUP_MODEL_ID) {
      const main = getMainWindow()
      if (
        !main ||
        main.isDestroyed() ||
        event.sender !== main.webContents ||
        event.senderFrame !== main.webContents.mainFrame
      )
        return { success: false, error: { message: 'Unauthorized' } }
    }
    return wrapHandler(
      async (modelId: string) => installStructuredGenerationModel(modelId),
      modelIdSchema
    )(event, ...args)
  })

  ipcMain.handle(
    'structuredGeneration:activateModel',
    wrapHandler(
      async (modelId: string) => activateStructuredGenerationModel(modelId),
      modelIdSchema
    )
  )
}

/** Called from service event lifecycle to pause authoring inference. */
export function onStructuredGenerationServiceRunStarted(): void {
  interruptCleanup()
  setStructuredGenerationServiceRunActive(true)
  preemptStructuredGenerationAuthoring('Service run started')
}

export function onStructuredGenerationServiceRunEnded(): void {
  setStructuredGenerationServiceRunActive(false)
}
