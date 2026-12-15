import { defineGuardCard } from '@/features/guard-cards/core/registry'
import { resolveGuardCardTitle } from '@/features/guard-cards/core/title'

export const clusterCommandCard = defineGuardCard({
  kind: 'cluster.command.execute',
  icon: 'mdi-console-line',
  confirmLabelKey: 'guard.cards.clusterCommand.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.clusterCommand', headline, t, fallbackSummary, { withCount: true }),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.commandAndTargets',
      blocks: ['targets', 'code'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const clusterFileDeployCard = defineGuardCard({
  kind: 'cluster.file.deploy',
  icon: 'mdi-file-send-outline',
  confirmLabelKey: 'guard.cards.clusterFileDeploy.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.clusterFileDeploy', headline, t, fallbackSummary, { withCount: true }),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.filesAndTargets',
      blocks: ['files', 'targets'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const clusterPlaybookRunCard = defineGuardCard({
  kind: 'cluster.playbook.run',
  icon: 'mdi-play-box-multiple-outline',
  confirmLabelKey: 'guard.cards.clusterPlaybookRun.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.clusterPlaybookRun', headline, t, fallbackSummary, { withCount: true }),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.playbookAndTargets',
      blocks: ['targets', 'plan', 'code'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const clusterDriftRemediateCard = defineGuardCard({
  kind: 'cluster.drift.remediate',
  icon: 'mdi-file-compare',
  confirmLabelKey: 'guard.cards.clusterDriftRemediate.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.clusterDriftRemediate', headline, t, fallbackSummary, { withCount: true }),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.driftAndTargets',
      blocks: ['targets', 'diff'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const clusterGroupTaskScheduleCard = defineGuardCard({
  kind: 'cluster.group_task.schedule',
  icon: 'mdi-calendar-clock-outline',
  confirmLabelKey: 'guard.cards.clusterGroupTaskSchedule.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.clusterGroupTaskSchedule', headline, t, fallbackSummary, { withCount: true }),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.schedulePlanAndTargets',
      blocks: ['plan', 'code', 'targets'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const clusterFederationExecuteCard = defineGuardCard({
  kind: 'cluster.federation.execute',
  icon: 'mdi-lan',
  confirmLabelKey: 'guard.cards.clusterFederationExecute.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.clusterFederationExecute', headline, t, fallbackSummary, { withCount: true }),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.commandAndTargets',
      blocks: ['targets', 'code'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const clusterMaintenanceRunCard = defineGuardCard({
  kind: 'cluster.maintenance.run',
  icon: 'mdi-wrench-clock-outline',
  confirmLabelKey: 'guard.cards.clusterMaintenanceRun.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.clusterMaintenanceRun', headline, t, fallbackSummary, { withCount: true }),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.maintenancePlanAndTargets',
      blocks: ['plan', 'targets'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const clusterGuardCards = [
  clusterCommandCard,
  clusterFileDeployCard,
  clusterPlaybookRunCard,
  clusterDriftRemediateCard,
  clusterGroupTaskScheduleCard,
  clusterFederationExecuteCard,
  clusterMaintenanceRunCard,
] as const
