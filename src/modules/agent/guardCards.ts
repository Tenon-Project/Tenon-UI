import { defineGuardCard } from '@/features/guard-cards/core/registry'
import { resolveGuardCardTitle } from '@/features/guard-cards/core/title'

export const agentToolCallCard = defineGuardCard({
  kind: 'agent.tool.call',
  icon: 'mdi-robot-outline',
  confirmLabelKey: 'guard.cards.agentToolCall.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.agentToolCall', headline, t, fallbackSummary),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.toolArgs',
      blocks: ['tool_args'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const agentGuardCards = [
  agentToolCallCard,
] as const
