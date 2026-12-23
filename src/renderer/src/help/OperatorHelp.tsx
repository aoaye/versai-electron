import { ArrowRight, BookOpen, CaretDown, MagnifyingGlass } from '@phosphor-icons/react'
import React, { useRef, useState } from 'react'
import { Button, Input, Modal } from '../components/ui'
import { HelpDictation } from './HelpDictation'
import { isHelpAction, manualEdition, searchManual, type HelpAction } from './operatorManual'

export function OperatorHelp({
  context,
  onClose,
  onNavigate
}: {
  context: string
  onClose: () => void
  onNavigate: (action: HelpAction) => void
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const [error, setError] = useState('')
  const results = React.useMemo(() => searchManual(query, context), [query, context])
  const activeTopic = expanded ?? (query ? results[0]?.id : undefined)
  const topicList = useRef<HTMLDivElement>(null)
  const topicId = React.useId()
  return (
    <Modal
      isOpen
      title="Operator help"
      size="lg"
      onClose={onClose}
      bodyClassName="flex min-h-0 flex-col overflow-hidden"
      footer={
        <>
          <span className="text-xs text-text-secondary">
            Operator manual · Edition {manualEdition}
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            leftIcon={<BookOpen size={16} />}
            onClick={() =>
              void window.api.help
                .openManual()
                .catch(() => setError('Could not open the manual in your browser.'))
            }
          >
            Open standalone manual
          </Button>
        </>
      }
      contentProps={{
        onOpenAutoFocus: (event) => {
          event.preventDefault()
          input.current?.focus()
        }
      }}
    >
      <form
        className="flex flex-col gap-sm p-lg border-b border-border-subtle"
        onSubmit={(event) => {
          event.preventDefault()
          setQuery(draft.trim())
          setExpanded(null)
          if (topicList.current) topicList.current.scrollTop = 0
        }}
      >
        <div className="flex items-end gap-sm">
          <Input
            ref={input}
            label="What are you trying to do?"
            value={draft}
            className="w-full"
            placeholder="For example, how do I import a song?"
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" variant="primary" leftIcon={<MagnifyingGlass size={16} />}>
            Search
          </Button>
        </div>
        <HelpDictation
          onText={(text) => {
            setDraft((value) => [value.trim(), text].filter(Boolean).join(' '))
            input.current?.focus()
          }}
        />
      </form>
      <div
        ref={topicList}
        role="region"
        aria-label="Workflow instructions"
        tabIndex={0}
        className="operator-workflows min-h-0 h-[min(46vh,432px)] overflow-y-auto scroll-py-md p-lg"
      >
        <h3 className="text-sm font-semibold text-text-primary mb-sm">
          {query ? 'Search results' : 'Workflows for this workspace'}
        </h3>
        {!results.length && (
          <div className="flex flex-col items-center gap-md py-xl text-sm text-text-secondary">
            <p role="status">No matching workflows. Try a control name such as Import Song.</p>
            <Button
              onClick={() => {
                setQuery('')
                setDraft('')
                setExpanded(null)
                input.current?.focus()
              }}
            >
              Browse all workflows
            </Button>
          </div>
        )}
        {results.map((topic) => {
          const open = activeTopic === topic.id
          const id = topicId + topic.id
          const action = topic.action
          return (
            <section key={topic.id} className="border-b border-border-subtle last:border-0">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={open ? id : undefined}
                className="flex items-center justify-between gap-sm w-full py-sm px-xs rounded-md text-left text-sm text-text-primary font-medium hover:bg-background-secondary aria-expanded:text-action-primary"
                onClick={() => setExpanded(open ? '' : topic.id)}
              >
                {topic.title}
                <CaretDown className={open ? 'rotate-180' : ''} size={15} aria-hidden />
              </button>
              {open && (
                <div
                  id={id}
                  className="flex flex-col gap-[var(--ui-space)] px-xs pt-[var(--ui-gap)] pb-[var(--ui-space)] text-sm text-text-secondary"
                >
                  <div className="flex items-center justify-between gap-md flex-wrap">
                    <p className="text-xs font-medium">{topic.path}</p>
                    {isHelpAction(action) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        rightIcon={<ArrowRight size={14} />}
                        onClick={() => onNavigate(action)}
                      >
                        {topic.actionLabel}
                      </Button>
                    )}
                  </div>
                  <ol className="flex flex-col gap-[var(--ui-gap)] list-decimal pl-lg leading-relaxed">
                    {topic.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}
            </section>
          )
        })}
      </div>
      {error && (
        <p className="px-lg pb-md text-sm text-action-danger" role="alert">
          {error}
        </p>
      )}
    </Modal>
  )
}
