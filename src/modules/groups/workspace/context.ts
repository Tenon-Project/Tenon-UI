import { inject, type ComputedRef, type InjectionKey, type Ref } from 'vue'

export interface ClusterWorkspaceGroupOption {
  id: number
  name: string
}

export interface ClusterWorkspaceTargetSummary {
  memberCount: number
  onlineCount: number
  loading: boolean
  error?: boolean
}

export interface ClusterWorkspaceContext {
  groups: Ref<ClusterWorkspaceGroupOption[]>
  selectedGroupId: Ref<number | null>
  selectedGroup: ComputedRef<ClusterWorkspaceGroupOption | null>
  selectedGroupSummary: Ref<ClusterWorkspaceTargetSummary>
  loadingGroups: Ref<boolean>
  reloadGroups: () => Promise<void>
  selectGroup?: (groupId: number) => Promise<void>
  navigate: (routeName: string) => Promise<void>
}

export const CLUSTER_WORKSPACE_CONTEXT: InjectionKey<ClusterWorkspaceContext> = Symbol('cluster-workspace-context')

/**
 * 集群能力页的唯一上下文入口。
 *
 * 所有正式能力页都由 ClusterWorkspaceFrame 承载；缺少 provider 说明路由或
 * 测试装配已绕过工作区边界，应立即失败，避免页面悄悄维护第二套目标状态。
 */
export function useClusterWorkspaceContext(): ClusterWorkspaceContext {
  const context = inject(CLUSTER_WORKSPACE_CONTEXT)
  if (!context) throw new Error('cluster capability must be rendered inside ClusterWorkspaceFrame')
  return context
}
