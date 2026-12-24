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
  const flow = useServiceFlowStore.getState()
  const select = plan.select === 'always' || (plan.select === 'if-empty' && deps.items.length === 0)
  flow.commitDraft({
    items: insertAgendaItems(deps.items, deps.activeId, plan.item, plan.insert),
    slidesByItemId: { ...flow.slidesByItemId, [plan.item.id]: plan.slides },
    activeId: select ? plan.item.id : flow.activeId
  })
  deps.markDirty()
  if (select) deps.selectItem(plan.item.id)
}
