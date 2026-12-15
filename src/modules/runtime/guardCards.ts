import { defineGuardCard } from '@/features/guard-cards/core/registry'
import { resolveGuardCardTitle } from '@/features/guard-cards/core/title'

export const runtimeHostForceReleaseCard = defineGuardCard({
  kind: 'runtime.host.force_release',
  icon: 'mdi-lan-disconnect',
  confirmLabelKey: 'guard.cards.runtimeHostForceRelease.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.runtimeHostForceRelease', headline, t, fallbackSummary),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.targetAndParams',
      blocks: ['targets', 'key_values'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const runtimeGuardCards = [
  runtimeHostForceReleaseCard,
] as const
