import type { ProjectItem } from '../../../shared/types'
import { useServiceFlowStore } from '../stores/serviceFlowStore'
import { insertAgendaItems, type AgendaAddPlan } from './addToAgendaBuilders'

export interface CommitAgendaPlanDeps {
  items: ProjectItem[]
  activeId: string
  markDirty: () => void
  selectItem: (id: string) => void
}

export function commitAgendaPlan(plan: AgendaAddPlan, deps: CommitAgendaPlanDeps): void {
  useServiceFlowStore.getState().setSlidesForItem(plan.item.id, plan.slides)
  useServiceFlowStore
    .getState()
    .setItems(insertAgendaItems(deps.items, deps.activeId, plan.item, plan.insert))
  deps.markDirty()
  if (plan.select === 'always' || deps.items.length === 0) {
    deps.selectItem(plan.item.id)
  }
}
