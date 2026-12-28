<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import { hasPermission } from "@/shared/session/user";
import { acceleratorSummaryLabel } from '@/shared/utils/acceleratorDisplay'
import { formatAgentVersion, stripAgentVersionPrefix } from '@/shared/utils/agentVersion'
import AgentUpgradeConfirmDialog from "@/components/nodeControl/AgentUpgradeConfirmDialog.vue";

export default defineComponent({
  name: "advancedView",
  components: { AgentUpgradeConfirmDialog },
  props: {
    nodeList: {
      type: Array,
      required: true
    }
  },
  emits: ['action:del_node', 'action:reset_token', 'action:edit', 'action:click_status', 'action:click_tag', 'action:quick_detail', 'action:batch_delete', 'action:batch_upgrade'],
  data: () => {
    return {
      select: [],
      upgradeDialogOpen: false,
      upgradeTarget: null,
    }
  },
  methods: {
    hasPermission,
    formatAgentVersion,
    stripAgentVersionPrefix,
    openUpgradeConfirm(item) {
      this.upgradeTarget = {
        uuid: item.uuid,
        name: item.name,
        agent_version: item.agent_version,
        latest_agent_version: item.latest_agent_version,
        online: Boolean(item.baseData?.online),
        os_type: item.os_type || item.baseData?.platform || '',
        platform: item.baseData?.platform || '',
        safe_flags: item.safe_flags || null,
      }
      this.upgradeDialogOpen = true
    },
    openUninstallProgress(item) {
      const query = { panel: 'install' }
      if (item.delete_task_id) query.task_id = item.delete_task_id
      this.$router.push({ name: 'nodeControl', hash: `#${item.uuid}`, query })
    },
    openDeployClient(item) {
      this.$router.push({ name: 'nodeControl', hash: `#${item.uuid}`, query: { panel: 'install' } })
    },
    /**
     * 加速器摘要文案：使用率与设备数量。
     *
     * 逻辑统一放在共享工具里，保证节点列表与详情抽屉展示一致。
     */
    acceleratorSummary(baseData) {
      return acceleratorSummaryLabel(baseData?.gpu_count, baseData?.gpu_usage)
    },
    isUninitialized(item) {
      return !item.baseData.online && item.baseData.platform === '\u672a\u77e5'
    },
    statusMeta(item) {
      if (item.baseData.online) {
        return {
          key: 'online',
          label: this.$t('node.list.baseInfo.online'),
          icon: 'mdi:mdi-check-circle-outline'
        }
      }
      if (this.isUninitialized(item)) {
        return {
          key: 'uninitialized',
          label: this.$t('node.list.baseInfo.uninitialized'),
          icon: 'mdi:mdi-progress-question'
        }
      }
      return {
        key: 'offline',
        label: this.$t('node.list.baseInfo.offline'),
        icon: 'mdi:mdi-close-circle-outline'
      }
    }
  }
})
</script>

<template>
  <div class="node-table-wrapper">
    <div v-if="select.length" class="node-table-selection" aria-live="polite">
    <span>{{ $t('node.list.bulk.selected', { count: select.length }) }}</span>
    <div class="d-flex align-center ga-1">
      <v-btn
        v-if="select.length === 1"
        size="small"
        variant="text"
        prepend-icon="mdi-information-outline"
        @click="$emit('action:quick_detail', select[0])"
      >
        {{ $t('node.list.bulk.inspect') }}
      </v-btn>
      <v-btn
        v-if="hasPermission('node.edit')"
        data-testid="node-list-batch-upgrade"
        size="small"
        color="primary"
        variant="tonal"
        prepend-icon="mdi-rocket-launch-outline"
        @click="$emit('action:batch_upgrade', [...select])"
      >
        {{ $t('node.list.bulk.upgradeAgent') }}
      </v-btn>
      <v-btn
        v-if="hasPermission('node.edit')"
        data-testid="node-list-batch-delete"
        size="small"
        color="error"
        variant="tonal"
        prepend-icon="mdi-delete-outline"
        @click="$emit('action:batch_delete', [...select])"
      >
        {{ $t('node.list.bulk.deleteNodes') }}
      </v-btn>
      <v-btn size="small" variant="text" @click="select = []">{{ $t('node.list.bulk.clear') }}</v-btn>
    </div>
  </div>
  <v-table class="node-table sm-list-table--page">
    <thead>
    <tr>
      <th class="node-table__check"></th>
      <th class="text-left node-table__name">
        {{ $t('node.list.table.nodeName') }}
      </th>
      <th class="text-left">
        {{ $t('common.fields.status') }}
      </th>
      <th class="text-left">
        {{ $t('node.list.table.group') }}
      </th>
      <th class="text-left">
        {{ $t('node.list.table.hostname') }}
      </th>
      <th class="text-left">
        {{ $t('node.list.table.platform') }}
      </th>
      <th class="text-left node-table__metric">
        {{ $t('node.list.baseInfo.cpuUsage') }}
      </th>
      <th class="text-left node-table__metric">
        {{ $t('node.list.baseInfo.memoryUsage') }}
      </th>
      <th class="text-left node-table__metric">
        {{ $t('node.list.resource.storage') }}
      </th>
      <th class="text-left node-table__metric">
        {{ $t('node.list.resource.accelerator') }}
      </th>
      <th class="text-left node-table__alarm">
        {{ $t('node.list.resource.alerts') }}
      </th>
      <th class="text-left">
        {{ $t('node.list.table.actions') }}
      </th>
    </tr>
    </thead>
    <tbody>
    <tr
      v-for="item in nodeList"
      :key="item.uuid"
    >
      <td class="node-table__check">
        <v-checkbox :value="item.uuid" v-model="select" density="compact" hide-details></v-checkbox>
      </td>
      <td
        @click='this.$router.push({name:"nodeControl", hash: `#${item.uuid}`})'
        :title="item.name"
      >
        <div class="node-name-cell">
          <span class="cursor-pointer table-name">{{ item.name }}</span>
          <v-chip
            v-if="formatAgentVersion(item.agent_version)"
            size="x-small"
            variant="outlined"
          >
            {{ formatAgentVersion(item.agent_version) }}
          </v-chip>
          <v-chip
            v-if="item.upgrade_available"
            size="x-small"
            color="warning"
            variant="tonal"
            class="cursor-pointer"
            data-testid="node-upgrade-chip"
            @click.stop="openUpgradeConfirm(item)"
          >
            {{ stripAgentVersionPrefix(item.latest_agent_version) ? $t('node.list.version.upgradeAvailable', { version: stripAgentVersionPrefix(item.latest_agent_version) }) : $t('node.list.version.upgradeBadge') }}
          </v-chip>
          <v-chip
            v-if="item.delete_state === 'uninstalling'"
            size="x-small"
            color="warning"
            variant="tonal"
            class="cursor-pointer"
            data-testid="node-uninstalling-chip"
            @click.stop="openUninstallProgress(item)"
          >
            {{ $t('node.list.deleteState.uninstalling') }}
          </v-chip>
          <v-chip
            v-else-if="item.delete_state === 'uninstall_failed'"
            size="x-small"
            color="error"
            variant="tonal"
            class="cursor-pointer"
            data-testid="node-uninstall-failed-chip"
            @click.stop="$emit('action:del_node', item.uuid)"
          >
            {{ $t('node.list.deleteState.uninstallFailed') }}
          </v-chip>
          <v-icon
            v-if="item.enable_auth_restrictions"
            color="warning"
            size="15"
            :title="$t('node.list.tooltips.authRestrictionEnabled')"
          >
            mdi:mdi-lock-outline
          </v-icon>
        </div>
        <div class="node-tags" v-if="item.tags?.length > 0">
          <button
            v-for="tag in (item.tags || []).slice(0, 2)"
            :key="tag"
            type="button"
            @click.stop="$emit('action:click_tag', tag)"
          >
            {{ tag }}
          </button>
          <span v-if="item.tags?.length > 2">+{{ item.tags.length - 2 }}</span>
        </div>
      </td>
      <td>
        <button
          class="table-status-chip"
          :class="`table-status-chip--${statusMeta(item).key}`"
          type="button"
          @click="$emit('action:click_status', statusMeta(item).key)"
        >
          <v-icon :icon="statusMeta(item).icon" size="15"/>
          {{ statusMeta(item).label }}
        </button>
      </td>
      <td class="node-table__text-cell" :title="item.group || $t('common.fields.none')">
        <span class="sm-cell-ellipsis">{{ item.group ? item.group : $t('common.fields.none') }}</span>
      </td>
      <td class="node-table__text-cell" :title="item.baseData ? item.baseData.hostname : $t('common.fields.unknown')">
        <span class="sm-cell-ellipsis">{{ item.baseData ? item.baseData.hostname : $t('common.fields.unknown') }}</span>
      </td>
      <td class="node-table__text-cell" :title="item.baseData ? item.baseData.platform : $t('common.fields.unknown')">
        <span class="sm-cell-ellipsis">{{ item.baseData ? item.baseData.platform : $t('common.fields.unknown') }}</span>
      </td>
      <td class="node-table__metric">
        {{ item.baseData.online ? item.baseData.cpu_usage : $t('common.fields.unknown') }}
      </td>
      <td class="node-table__metric">
        {{ item.baseData.online ? item.baseData.memory_used : $t('common.fields.unknown') }}
      </td>
      <td class="node-table__metric">
        {{ item.baseData.online ? item.baseData.storage_used : $t('common.fields.unknown') }}
      </td>
      <td class="node-table__metric">
        {{ acceleratorSummary(item.baseData) }}
      </td>
      <td class="node-table__alarm">
        <v-chip v-if="item.warning_count" color="warning" size="x-small" variant="tonal">{{ item.warning_count }}</v-chip>
        <span v-else>—</span>
      </td>
      <td>
        <div class="sm-row-actions sm-row-actions--start action-btn">
        <v-btn
          v-if="isUninitialized(item) && hasPermission('node.edit')"
          data-testid="node-table-deploy-client"
          icon="mdi:mdi-rocket-launch-outline"
          variant="tonal"
          size="small"
          color="primary"
          :title="$t('node.list.actions.deployClient')"
          :aria-label="$t('node.list.actions.deployClient')"
          @click="openDeployClient(item)"
        />
        <v-btn
          icon="mdi:mdi-information-outline"
          variant="text"
          size="small"
          :title="$t('node.list.quickDetail.open')"
          @click="$emit('action:quick_detail', item.uuid)"
        />
        <v-btn
          icon="mdi:mdi-pencil-outline"
          variant="text"
          size="small"
          color="primary"
          :title="$t('node.list.actions.editNode')"
          @click="$emit('action:edit', item.uuid)"
          :disabled="!hasPermission('node.edit')"
        />
        <v-btn
          icon="mdi:mdi-key-variant"
          variant="text"
          size="small"
          color="warning"
          :title="$t('node.list.actions.resetToken')"
          @click="$emit('action:reset_token', item.uuid)"
          :disabled="!hasPermission('node.edit')"
        />
        <v-btn
          icon="mdi:mdi-trash-can-outline"
          variant="text"
          size="small"
          color="error"
          :title="$t('node.list.actions.deleteNode')"
          @click="$emit('action:del_node', item.uuid)"
          :disabled="!hasPermission('node.edit')"
        />
        </div>
      </td>
    </tr>
    </tbody>
  </v-table>
  <AgentUpgradeConfirmDialog
    v-model="upgradeDialogOpen"
    :node="upgradeTarget"
  />
  </div>
</template>

<style scoped>
.node-table {
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius);
  box-shadow: var(--sm-shadow);
  background: rgb(var(--v-theme-surface));
}

.node-table :deep(table) {
  table-layout: fixed;
}

.node-table :deep(th) {
  height: 44px;
  color: var(--sm-muted);
  font-size: 12px;
  font-weight: 700;
}

.node-table :deep(td) {
  height: 64px;
  font-size: 13px;
  vertical-align: middle;
}

.node-table__check {
  width: 48px;
}

.node-table__name {
  width: 230px;
}

.node-table__metric {
  width: 108px;
}

.node-table__alarm {
  width: 72px;
}

.node-table-selection {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 44px;
  padding: 6px 10px 6px 14px;
  border: 1px solid rgba(var(--v-theme-primary), .22);
  border-radius: 8px 8px 0 0;
  background: rgba(var(--v-theme-primary), .06);
  color: rgb(var(--v-theme-primary));
  font-size: 12px;
  font-weight: 700;
}

.node-table-selection div {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.node-name-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.table-name {
  display: inline-block;
  max-width: 180px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: rgb(var(--v-theme-primary));
  font-weight: 700;
}

.node-tags {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 5px;
  min-width: 0;
}

.node-tags button,
.node-tags span {
  max-width: 72px;
  overflow: hidden;
  padding: 2px 7px;
  border: 0;
  border-radius: 999px;
  background: rgba(var(--v-theme-primary), 0.1);
  color: rgb(var(--v-theme-primary));
  font: inherit;
  font-size: 11px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table-status-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 999px;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
}

.table-status-chip--online {
  border-color: rgba(var(--v-theme-success), 0.26);
  background: rgba(var(--v-theme-success), 0.11);
  color: rgb(var(--v-theme-success));
}

.table-status-chip--offline {
  border-color: rgba(var(--v-theme-error), 0.24);
  background: rgba(var(--v-theme-error), 0.1);
  color: rgb(var(--v-theme-error));
}

.table-status-chip--uninitialized {
  border-color: rgba(var(--v-theme-warning), 0.28);
  background: rgba(var(--v-theme-warning), 0.12);
  color: rgb(var(--v-theme-warning));
}

.action-btn {
  gap: 2px;
}

@media screen and (max-width: 980px) {
  .node-table {
    overflow-x: auto;
  }

  .node-table :deep(table) {
    min-width: 900px;
  }
}
</style>
