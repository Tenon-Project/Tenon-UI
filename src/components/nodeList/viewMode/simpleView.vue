<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import NodeBaseInfo from "@/components/nodeList/viewMode/simpleView/nodeBaseInfo.vue";
import AgentUpgradeConfirmDialog from "@/components/nodeControl/AgentUpgradeConfirmDialog.vue";
import { hasPermission } from "@/shared/session/user";
import { formatAgentVersion, stripAgentVersionPrefix } from '@/shared/utils/agentVersion'

export default defineComponent({
  name: "simpleView",
  components: {NodeBaseInfo, AgentUpgradeConfirmDialog},
  props: {
    nodeList: {
      type: Array,
      required: true
    }
  },
  emits: ['action:del_node', 'action:reset_token', 'action:click_tag', 'action:edit', 'action:click_status', 'action:quick_detail'],
  data: () => ({
    upgradeDialogOpen: false,
    upgradeTarget: null,
  }),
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
    isUninitialized(item) {
      return !item.baseData.online && item.baseData.platform === '\u672a\u77e5'
    },
    statusMeta(item) {
      if (item.baseData.online) {
        return {
          key: 'online',
          label: this.$t('node.list.baseInfo.online'),
          icon: 'mdi:mdi-lan-connect',
        }
      }
      if (this.isUninitialized(item)) {
        return {
          key: 'uninitialized',
          label: this.$t('node.list.baseInfo.uninitialized'),
          icon: 'mdi:mdi-lan-pending',
        }
      }
      return {
        key: 'offline',
        label: this.$t('node.list.baseInfo.offline'),
        icon: 'mdi:mdi-lan-disconnect',
      }
    }
  }
})
</script>

<template>
  <div class="machine-list">
    <v-card
      class="machine-item"
      v-for="item in nodeList"
      :key="item.uuid"
    >
      <div class="machine-item__header">
        <div class="machine-title">
          <div class="machine-title__text">
            <div class="machine-name-row">
              <button
                class="machine-name"
                type="button"
                :title="item.name"
                @click='this.$router.push({name:"nodeControl", hash: `#${item.uuid}`})'
              >
                {{ item.name }}
              </button>
              <button
                class="machine-status-pill"
                :class="`machine-status-pill--${statusMeta(item).key}`"
                type="button"
                @click="$emit('action:click_status', statusMeta(item).key)"
              >
                <span class="machine-status-pill__dot" />
                {{ statusMeta(item).label }}
              </button>
              <v-icon
                v-if="item.enable_auth_restrictions"
                color="warning"
                size="15"
                :title="$t('node.list.tooltips.authRestrictionEnabled')"
              >
                mdi:mdi-lock-outline
              </v-icon>
            </div>
            <span class="machine-subtitle d-flex align-center flex-wrap ga-1">
              <span>{{ item.baseData.hostname || $t('common.fields.unknown') }}</span>
              <v-chip v-if="formatAgentVersion(item.agent_version)" size="x-small" variant="outlined">{{ formatAgentVersion(item.agent_version) }}</v-chip>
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
            </span>
          </div>
        </div>
        <div class="machine-action">
          <v-btn
            icon="mdi:mdi-information-outline"
            variant="text"
            size="x-small"
            class="machine-action__btn"
            :title="$t('node.list.quickDetail.open')"
            @click="$emit('action:quick_detail', item.uuid)"
          />
          <v-btn
            icon="mdi:mdi-pencil-outline"
            variant="text"
            size="x-small"
            class="machine-action__btn machine-action__btn--primary"
            :title="$t('node.list.actions.editNode')"
            @click="$emit('action:edit', item.uuid)"
            :disabled="!hasPermission('node.edit')"
          />
          <v-btn
            icon="mdi:mdi-key-variant"
            variant="text"
            size="x-small"
            class="machine-action__btn machine-action__btn--warning"
            :title="$t('node.list.actions.resetToken')"
            @click="$emit('action:reset_token', item.uuid)"
            :disabled="!hasPermission('node.edit')"
          />
          <v-btn
            icon="mdi:mdi-trash-can-outline"
            color="error"
            :aria-label="$t('node.list.actions.deleteNode')"
            variant="text"
            size="x-small"
            class="machine-action__btn machine-action__btn--error"
            :title="$t('node.list.actions.deleteNode')"
            @click="$emit('action:del_node', item.uuid)"
            :disabled="!hasPermission('node.edit')"
          />
        </div>
      </div>

      <v-card-text class="machine-content">
        <node-base-info
          :uuid="item.uuid"
          :data="item"
          @click:status="args => $emit('action:click_status', args)"
        />
        <p class="description" v-if="item.description" :title="item.description">
          {{ item.description }}
        </p>
        <div class="tags" v-if="item.tags?.length > 0">
          <v-chip
            color="primary"
            variant="tonal"
            size="x-small"
            v-for="tag in item.tags"
            :key="tag"
            @click="$emit('action:click_tag', tag)"
          >
            {{ tag }}
          </v-chip>
        </div>
      </v-card-text>
      <v-card-actions class="machine-footer">
        <template v-if="isUninitialized(item) && hasPermission('node.edit')">
          <v-btn
            data-testid="node-card-deploy-client"
            color="primary"
            variant="flat"
            size="default"
            class="flex-grow-1"
            prepend-icon="mdi:mdi-rocket-launch-outline"
            @click="openDeployClient(item)"
          >
            {{ $t('node.list.actions.deployClient') }}
          </v-btn>
          <v-btn
            variant="tonal"
            size="default"
            icon="mdi:mdi-arrow-right"
            :title="$t('node.list.actions.enterControl')"
            :aria-label="$t('node.list.actions.enterControl')"
            @click='this.$router.push({name:"nodeControl", hash: `#${item.uuid}`})'
          />
        </template>
        <v-btn
          v-else
          color="primary"
          variant="tonal"
          size="default"
          block
          append-icon="mdi:mdi-arrow-right"
          @click='this.$router.push({name:"nodeControl", hash: `#${item.uuid}`})'
        >
          {{ $t('node.list.actions.enterControl') }}
        </v-btn>
      </v-card-actions>
    </v-card>
    <AgentUpgradeConfirmDialog
      v-model="upgradeDialogOpen"
      :node="upgradeTarget"
    />
  </div>
</template>

<style scoped>
.machine-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 410px), 1fr));
  gap: 20px;
}

.machine-item {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: var(--sm-radius, 10px);
  background: rgb(var(--v-theme-surface));
  box-shadow: var(--sm-shadow);
  transition:
    transform var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)),
    opacity var(--tenon-motion-duration-short, 160ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.machine-item:hover {
  border-color: rgba(var(--v-theme-primary), 0.36);
  transform: translateY(-1px);
}

.machine-item__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 18px 20px 16px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
  background: rgb(var(--v-theme-surface));
}

.machine-title {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 10px;
}

.machine-title__text {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.machine-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.machine-name {
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  cursor: pointer;
  font: inherit;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.machine-name:hover {
  color: rgb(var(--v-theme-primary));
}

.machine-status-pill {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 7px;
  border: 0;
  border-radius: 999px;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.5;
  cursor: pointer;
}

.machine-status-pill__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.machine-status-pill--online {
  background: rgba(var(--v-theme-success), 0.12);
  color: rgb(var(--v-theme-success));
}

.machine-status-pill--offline {
  background: rgba(var(--v-theme-error), 0.12);
  color: rgb(var(--v-theme-error));
}

.machine-status-pill--uninitialized {
  background: rgba(var(--v-theme-warning), 0.14);
  color: rgb(var(--v-theme-warning));
}

.machine-subtitle {
  max-width: 100%;
  overflow: hidden;
  color: var(--sm-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.machine-action {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 1px;
  margin-top: -2px;
}

.machine-action__btn {
  color: rgba(var(--v-theme-on-surface), 0.54) !important;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.machine-action__btn:hover {
  color: rgb(var(--v-theme-on-surface)) !important;
}

.machine-action__btn--primary:hover {
  color: rgb(var(--v-theme-primary)) !important;
}

.machine-action__btn--warning:hover {
  color: rgb(var(--v-theme-warning)) !important;
}

.machine-action__btn--error,
.machine-action__btn--error:hover {
  color: rgb(var(--v-theme-error)) !important;
}

.machine-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px 16px !important;
}

.description {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  color: var(--sm-muted);
  font-size: 12.5px;
  line-height: 1.5;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.tags .v-chip {
  max-width: 100%;
}

.machine-footer {
  padding: 0 20px 18px;
}

.machine-footer .v-btn {
  border-radius: 8px;
  font-weight: 600;
  letter-spacing: 0;
}

@media screen and (max-width: 760px) {
  .machine-list {
    grid-template-columns: 1fr;
  }
}

@media screen and (max-width: 460px) {
  .machine-item__header {
    flex-direction: column;
    padding: 12px;
  }

  .machine-action {
    align-self: flex-end;
  }

  .machine-content {
    padding: 12px !important;
  }

  .machine-footer {
    padding: 0 12px 12px;
  }
}
</style>
