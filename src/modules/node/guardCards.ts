import { defineGuardCard } from '@/features/guard-cards/core/registry'
import { resolveGuardCardTitle } from '@/features/guard-cards/core/title'

export const nodeMaintenanceWindowCard = defineGuardCard({
  kind: 'node.maintenance.window',
  icon: 'mdi-wrench-clock',
  confirmLabelKey: 'guard.cards.nodeMaintenanceWindow.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.nodeMaintenanceWindow', headline, t, fallbackSummary),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.maintenancePlanAndTargets',
      blocks: ['targets', 'plan'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const nodeMaintenancePreviewApplyCard = defineGuardCard({
  kind: 'node.maintenance.preview_apply',
  icon: 'mdi-playlist-check',
  confirmLabelKey: 'guard.cards.nodeMaintenancePreviewApply.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.nodeMaintenancePreviewApply', headline, t, fallbackSummary),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.maintenancePreview',
      blocks: ['targets', 'plan', 'dry_run'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const nodeMaintenanceEnterCard = defineGuardCard({
  kind: 'node.maintenance.enter',
  icon: 'mdi-tools',
  confirmLabelKey: 'guard.cards.nodeMaintenanceEnter.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.nodeMaintenanceEnter', headline, t, fallbackSummary),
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

export const nodeStorageOperateCard = defineGuardCard({
  kind: 'node.storage.operate',
  icon: 'mdi-harddisk',
  confirmLabelKey: 'guard.cards.nodeStorageOperate.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.nodeStorageOperate', headline, t, fallbackSummary),
  steps: [
    {
      id: 'content',
      labelKey: 'guard.steps.storageChanges',
      blocks: ['targets', 'key_values', 'diff'],
    },
    {
      id: 'impact',
      labelKey: 'guard.steps.impact',
      blocks: ['impact'],
    },
  ],
})

export const nodeSystemManageCard = defineGuardCard({
  kind: 'node.system.manage',
  icon: 'mdi-cog-outline',
  confirmLabelKey: 'guard.cards.nodeSystemManage.confirm',
  title: (headline, t, fallbackSummary) =>
    resolveGuardCardTitle('guard.cards.nodeSystemManage', headline, t, fallbackSummary),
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

export const nodeGuardCards = [
  nodeMaintenanceWindowCard,
  nodeMaintenancePreviewApplyCard,
  nodeMaintenanceEnterCard,
  nodeStorageOperateCard,
  nodeSystemManageCard,
] as const
