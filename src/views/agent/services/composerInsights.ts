import type { AgentEvent, AssistantTextEvent, FileChangeEvent } from '../types/events.ts'

export interface ComposerTodoItem {
  id?:string
  dependencies?:string[]
  artifacts?:string[]
  text: string
  done: boolean
  status?:'pending'|'in_progress'|'completed'|'blocked'|'cancelled'
}

export interface ComposerInsight {
  todos: ComposerTodoItem[]
  activeStep: number
  totalSteps: number
  fileCount: number
  additions: number
  deletions: number
  combinedDiff: string
}

function latestRunId(events: AgentEvent[]) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const runId = events[index].runId
    if (runId) return runId
  }
  return ''
}

function runScopedEvents(events: AgentEvent[]) {
  const runId = latestRunId(events)
  return runId ? events.filter((event) => event.runId === runId || !event.runId) : events
}

export function extractTodos(content: string, limit = 12): ComposerTodoItem[] {
  const todos: ComposerTodoItem[] = []
  const pattern = /^\s*(?:[-*]|\d+[.)])\s+\[([ xX])\]\s+(.+?)\s*$/gm
  let match = pattern.exec(content)
  while (match) {
    todos.push({
      done: match[1].toLowerCase() === 'x',
      text: match[2].replace(/`([^`]+)`/g, '$1').trim(),
    })
    match = pattern.exec(content)
  }
  return todos.slice(0, limit)
}

function latestAssistantText(events: AgentEvent[]) {
  const texts = events.filter((event): event is AssistantTextEvent => event.kind === 'assistant_text' && Boolean(event.content.trim()))
  return texts[texts.length - 1]?.content || ''
}

function summarizeChanges(events: AgentEvent[]) {
  const files = new Set<string>()
  let additions = 0
  let deletions = 0
  const diffParts: string[] = []

  for (const event of events) {
    if (event.kind !== 'file_change') continue
    for (const change of (event as FileChangeEvent).changes) {
      if (change.path) files.add(change.path)
      additions += Number(change.additions || 0)
      deletions += Number(change.deletions || 0)
      if (change.diff) {
        diffParts.push(`diff -- ${change.path}\n${change.diff}`)
      }
    }
  }

  return {
    fileCount: files.size,
    additions,
    deletions,
    combinedDiff: diffParts.join('\n\n'),
  }
}

export function buildComposerInsight(events: AgentEvent[]): ComposerInsight | null {
  const scoped = runScopedEvents(events)
  const todos = extractTodos(latestAssistantText(scoped))
  const changes = summarizeChanges(scoped)
  if (!todos.length && !changes.fileCount) return null
  const firstOpenIndex = todos.findIndex((todo) => !todo.done)
  return {
    todos,
    activeStep: firstOpenIndex >= 0 ? firstOpenIndex + 1 : todos.length,
    totalSteps: todos.length,
    ...changes,
  }
}
