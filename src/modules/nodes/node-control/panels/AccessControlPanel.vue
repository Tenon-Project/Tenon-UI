<script setup lang="ts">
import { computed } from 'vue'
import ResourceAccessControlPanel from '@/components/permissions/ResourceAccessControlPanel.vue'
import type { NodeControlBaseInfo } from '../protocol'

defineOptions({ name: 'AccessControlPanel' })

/**
 * 授权变更后通知工作区重算当前节点的有效权限。
 *
 * 变更可能直接作用于当前登录用户（例如为自己所在权限组加/撤授权），
 * 可用功能域必须按服务端最新判定刷新，不能在面板内自行推测。
 */
const emit = defineEmits<{ 'permissions-changed': [] }>()

const props = withDefaults(defineProps<{
  baseInfo?: NodeControlBaseInfo | null
  nodeUuid?: string
  effectivePermissions?: readonly string[] | null
}>(), {
  baseInfo: null,
  nodeUuid: '',
  effectivePermissions: null,
})

const MANAGE_PERMISSIONS = new Set(['*', 'node.access.manage', 'node.edit'])

const resolvedUuid = computed(() => String(props.baseInfo?.node_uuid || props.nodeUuid || ''))
const canManage = computed(() => Boolean(
  props.effectivePermissions?.some((permission) => MANAGE_PERMISSIONS.has(permission)),
))
</script>

<template>
  <ResourceAccessControlPanel
    v-if="resolvedUuid"
    scope-type="node"
    :scope-id="resolvedUuid"
    :can-manage="canManage"
    @changed="emit('permissions-changed')"
  />
</template>
