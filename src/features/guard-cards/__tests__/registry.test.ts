import { describe, expect, it } from 'vitest'
import { createGuardCardRegistry, defineGuardCard, getGuardCard, guardCardRegistry } from '../core/registry'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

const EXPECTED_CARDS = [
  {
    kind: 'cluster.command.execute',
    icon: 'mdi-console-line',
    confirmLabelKey: 'guard.cards.clusterCommand.confirm',
    stepBlocks: [['targets', 'code'], ['impact']],
  },
  {
    kind: 'cluster.file.deploy',
    icon: 'mdi-file-send-outline',
    confirmLabelKey: 'guard.cards.clusterFileDeploy.confirm',
    stepBlocks: [['files', 'targets'], ['impact']],
  },
  {
    kind: 'cluster.playbook.run',
    icon: 'mdi-play-box-multiple-outline',
    confirmLabelKey: 'guard.cards.clusterPlaybookRun.confirm',
    stepBlocks: [['targets', 'plan', 'code'], ['impact']],
  },
  {
    kind: 'cluster.drift.remediate',
    icon: 'mdi-file-compare',
    confirmLabelKey: 'guard.cards.clusterDriftRemediate.confirm',
    stepBlocks: [['targets', 'diff'], ['impact']],
  },
  {
    kind: 'cluster.group_task.schedule',
    icon: 'mdi-calendar-clock-outline',
    confirmLabelKey: 'guard.cards.clusterGroupTaskSchedule.confirm',
    stepBlocks: [['plan', 'code', 'targets'], ['impact']],
  },
  {
    kind: 'cluster.federation.execute',
    icon: 'mdi-lan',
    confirmLabelKey: 'guard.cards.clusterFederationExecute.confirm',
    stepBlocks: [['targets', 'code'], ['impact']],
  },
  {
    kind: 'cluster.maintenance.run',
    icon: 'mdi-wrench-clock-outline',
    confirmLabelKey: 'guard.cards.clusterMaintenanceRun.confirm',
    stepBlocks: [['plan', 'targets'], ['impact']],
  },
  {
    kind: 'node.maintenance.window',
    icon: 'mdi-wrench-clock',
    confirmLabelKey: 'guard.cards.nodeMaintenanceWindow.confirm',
    stepBlocks: [['targets', 'plan'], ['impact']],
  },
  {
    kind: 'node.maintenance.preview_apply',
    icon: 'mdi-playlist-check',
    confirmLabelKey: 'guard.cards.nodeMaintenancePreviewApply.confirm',
    stepBlocks: [['targets', 'plan', 'dry_run'], ['impact']],
  },
  {
    kind: 'node.maintenance.enter',
    icon: 'mdi-tools',
    confirmLabelKey: 'guard.cards.nodeMaintenanceEnter.confirm',
    stepBlocks: [['targets', 'key_values'], ['impact']],
  },
  {
    kind: 'node.storage.operate',
    icon: 'mdi-harddisk',
    confirmLabelKey: 'guard.cards.nodeStorageOperate.confirm',
    stepBlocks: [['targets', 'key_values', 'diff'], ['impact']],
  },
  {
    kind: 'node.system.manage',
    icon: 'mdi-cog-outline',
    confirmLabelKey: 'guard.cards.nodeSystemManage.confirm',
    stepBlocks: [['targets', 'key_values'], ['impact']],
  },
  {
    kind: 'runtime.host.force_release',
    icon: 'mdi-lan-disconnect',
    confirmLabelKey: 'guard.cards.runtimeHostForceRelease.confirm',
    stepBlocks: [['targets', 'key_values'], ['impact']],
  },
  {
    kind: 'agent.tool.call',
    icon: 'mdi-robot-outline',
    confirmLabelKey: 'guard.cards.agentToolCall.confirm',
    stepBlocks: [['tool_args'], ['impact']],
  },
] as const

describe('guardCardRegistry', () => {
  it('registers all 14 built-in kinds with expected icons, steps and frozen registry', () => {
    expect(guardCardRegistry.size).toBe(14)
    expect(Object.isFrozen(guardCardRegistry)).toBe(true)

    for (const spec of EXPECTED_CARDS) {
      const card = getGuardCard(spec.kind)
      expect(card, `${spec.kind} should be registered`).toBeDefined()
      expect(card?.icon).toBe(spec.icon)
      expect(card?.confirmLabelKey).toBe(spec.confirmLabelKey)
      expect(card?.steps.map((s) => [...s.blocks])).toEqual(spec.stepBlocks)
      expect(Object.isFrozen(card)).toBe(true)
    }
  })

  it('resolves headline titles with graceful fallback when object_label or count is missing', () => {
    const i18n = createAgentCoreI18n('zh-CN')
    const t = (key: string, params?: Record<string, unknown>) => i18n.global.t(key, params ?? {})

    for (const spec of EXPECTED_CARDS) {
      const card = getGuardCard(spec.kind)!
      const full = card.title({ action: 'run', object_kind: 'target', object_label: 'prod-01', count: 4 }, t)
      expect(full).toContain('prod-01')

      const labelOnly = card.title({ action: 'run', object_kind: 'target', object_label: 'prod-01' }, t)
      expect(labelOnly).toContain('prod-01')
      expect(labelOnly).not.toContain('0 个目标')

      const countOnly = card.title({ action: 'run', object_kind: 'target', count: 3 }, t)
      expect(countOnly).toContain('3')

      const withSummary = card.title(null, t, '自定义摘要')
      expect(withSummary).toBe('自定义摘要')

      const fallback = card.title(null, t)
      expect(fallback.length).toBeGreaterThan(0)
      expect(fallback).not.toContain('guard.cards.')
    }
  })

  it('renders semantically accurate titles for the 5 fixed built-in kinds', () => {
    const zhI18n = createAgentCoreI18n('zh-CN')
    const zhT = (key: string, params?: Record<string, unknown>) => zhI18n.global.t(key, params ?? {})
    const enI18n = createAgentCoreI18n('en')
    const enT = (key: string, params?: Record<string, unknown>) => enI18n.global.t(key, params ?? {})

    expect(
      getGuardCard('cluster.file.deploy')!.title(
        { action: 'deploy', object_kind: 'bundle', object_label: 'nginx-conf', count: 3 },
        zhT,
      ),
    ).toBe('分发文件包「nginx-conf」（3 个文件）')
    expect(
      getGuardCard('cluster.file.deploy')!.title(
        { action: 'deploy', object_kind: 'bundle', object_label: 'nginx-conf', count: 3 },
        enT,
      ),
    ).toBe('Deploy bundle "nginx-conf" (3 files)')

    expect(
      getGuardCard('cluster.playbook.run')!.title(
        { action: 'run', object_kind: 'playbook', object_label: 'rolling-upgrade', count: 5 },
        zhT,
      ),
    ).toBe('运行 Playbook「rolling-upgrade」（5 台节点）')

    expect(
      getGuardCard('cluster.group_task.schedule')!.title(
        { action: 'schedule', object_kind: 'task', object_label: 'nightly-backup', count: 4 },
        zhT,
      ),
    ).toBe('下发定时任务「nightly-backup」（4 台节点）')

    expect(
      getGuardCard('cluster.maintenance.run')!.title(
        { action: 'run', object_kind: 'maintenance', object_label: 'docker_prune', count: 6 },
        zhT,
      ),
    ).toBe('集群滚动维护：docker_prune（6 台节点）')

    expect(
      getGuardCard('node.storage.operate')!.title(
        { action: 'operate', object_kind: 'storage', object_label: '/dev/sdb1' },
        zhT,
      ),
    ).toBe('存储操作：/dev/sdb1')
  })

  it('returns undefined for unregistered kind or empty id', () => {
    expect(getGuardCard('unknown.nonexistent.kind')).toBeUndefined()
    expect(getGuardCard('')).toBeUndefined()
    expect(getGuardCard(undefined)).toBeUndefined()
  })

  it('throws immediately on duplicate kind registration', () => {
    const first = defineGuardCard({
      kind: 'demo.duplicate',
      icon: 'mdi-shield',
      title: () => 'First',
      confirmLabelKey: 'common.actions.confirm',
      steps: [],
    })
    const second = defineGuardCard({
      kind: 'demo.duplicate',
      icon: 'mdi-alert',
      title: () => 'Second',
      confirmLabelKey: 'common.actions.confirm',
      steps: [],
    })

    expect(() => createGuardCardRegistry([first, second])).toThrow(/Duplicate guard card registration/)
  })
})
