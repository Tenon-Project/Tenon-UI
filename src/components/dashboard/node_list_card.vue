<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import NotData from "@/components/emptyState/notData.vue";
import AppAnimatedNumber from '@/components/common/AppAnimatedNumber.vue'
import {getNodeListApi} from "@/shared/api/dashboard";

export default defineComponent({
  name: "node_list_card",
  components: {NotData, AppAnimatedNumber},
  data() {
    return {
      node_list: [],
      loading: true
    }
  },
  computed: {
    totalNodes() {
      return this.node_list.length
    },
    onlineCount() {
      return this.node_list.filter(item => item.online === true).length
    },
    offlineCount() {
      return this.node_list.filter(item => item.online === false).length
    },
    warningCount() {
      return this.node_list.filter(item => this.hasWarning(item)).length
    },
    attentionCount() {
      return this.node_list.filter(item => this.getNodeSeverity(item) > 0).length
    },
    onlineRate() {
      if (!this.totalNodes) return 0
      return Math.round((this.onlineCount / this.totalNodes) * 100)
    },
    healthTone() {
      if (this.offlineCount > 0) return 'error'
      if (this.warningCount > 0 || this.attentionCount > 0) return 'warning'
      return 'success'
    },
    primarySearch() {
      if (this.offlineCount > 0) return 'status:offline'
      if (this.warningCount > 0) return 'status:warning'
      if (this.node_list.some(item => item.online === null)) return 'status:uninitialized'
      return 'status:online'
    },
    sortedNodes() {
      return [...this.node_list].sort((a, b) => {
        const severityDiff = this.getNodeSeverity(b) - this.getNodeSeverity(a)
        if (severityDiff !== 0) return severityDiff
        return String(a.name || '').localeCompare(String(b.name || ''))
      })
    },
    visibleLimit() {
      return this.sortedNodes.length > 4 ? 3 : 4
    },
    visibleNodes() {
      return this.sortedNodes.slice(0, this.visibleLimit)
    },
    hiddenCount() {
      return Math.max(this.sortedNodes.length - this.visibleNodes.length, 0)
    },
    summaryItems() {
      return [
        {
          key: 'online',
          label: this.$t('dashboard.nodeList.online'),
          value: this.onlineCount,
          tone: 'success',
          search: 'status:online'
        },
        {
          key: 'offline',
          label: this.$t('dashboard.nodeList.offline'),
          value: this.offlineCount,
          tone: 'error',
          search: 'status:offline'
        },
        {
          key: 'warning',
          label: this.$t('dashboard.nodeList.warning'),
          value: this.warningCount,
          tone: 'warning',
          search: 'status:warning'
        }
      ]
    }
  },
  mounted() {
    this.get_node_list()
  },
  methods: {
    get_node_list() {
      this.loading = true
      getNodeListApi().then(r => {
        this.node_list = r.data || []
      }).catch((err) => { console.warn('加载节点列表失败:', err) }).finally(() => {
        this.loading = false
      })
    },
    getOnlineMeta(item) {
      if (item.online) {
        return {
          color: 'success',
          text: this.$t('dashboard.nodeList.online'),
          search: 'status:online'
        }
      }
      if (item.online === null) {
        return {
          color: 'warning',
          text: this.$t('dashboard.nodeList.uninitialized'),
          search: 'status:uninitialized'
        }
      }
      return {
        color: 'error',
        text: this.$t('dashboard.nodeList.offline'),
        search: 'status:offline'
      }
    },
    getWarningMeta(item) {
      if (!item.warning) {
        return {
          color: 'muted',
          text: this.$t('dashboard.nodeList.none')
        }
      }
      if (item.warning === 'Info') {
        return {
          color: 'success',
          text: this.$t('dashboard.nodeList.normal')
        }
      }
      return {
        color: 'warning',
        text: this.$t('dashboard.nodeList.warning')
      }
    },
    hasWarning(item) {
      return Boolean(item.warning && item.warning !== 'Info')
    },
    getNodeSeverity(item) {
      if (item.online === false) return 4
      if (this.hasWarning(item)) return 3
      if (item.online === null) return 2
      return 0
    },
    goToNode(item) {
      this.$router.push({name: 'nodeControl', hash: `#${item.uuid}`})
    },
    goToStatus(search) {
      this.$router.push(search ? {name: 'nodeList', query: {search}} : {name: 'nodeList'})
    }
  }
})
</script>

<template>
  <div class="node-health">
    <template v-if="loading && !node_list.length">
      <div class="node-health__score tenon-skeleton-block" aria-hidden="true" />
      <div class="node-health__content" aria-busy="true" :aria-label="$t('common.feedback.loading')">
        <div class="node-health__summary">
          <div v-for="item in summaryItems" :key="item.key" class="node-health__summary-item tenon-skeleton-block" />
        </div>
        <div class="node-health__meta">
          <span class="tenon-skeleton-block node-health__placeholder" />
        </div>
        <div class="tenon-skeleton-block node-health__placeholder" />
      </div>
    </template>

    <template v-else-if="node_list.length > 0">
      <button
        class="node-health__score"
        :class="`node-health__score--${healthTone}`"
        type="button"
        @click="goToStatus(primarySearch)"
      >
        <span class="node-health__score-label">{{ $t('dashboard.nodeList.healthScore') }}</span>
        <strong><AppAnimatedNumber :value="onlineRate" suffix="%" /></strong>
        <span><AppAnimatedNumber :value="onlineCount" />/<AppAnimatedNumber :value="totalNodes" /> {{ $t('dashboard.nodeList.online') }}</span>
      </button>

      <div class="node-health__content">
        <div class="node-health__summary">
          <button
            v-for="item in summaryItems"
            :key="item.key"
            class="node-health__summary-item"
            :class="`node-health__summary-item--${item.tone}`"
            type="button"
            @click="goToStatus(item.search)"
          >
            <span>{{ item.label }}</span>
            <strong><AppAnimatedNumber :value="item.value" /></strong>
          </button>
        </div>

        <div class="node-health__meta">
          <span>
            {{ attentionCount > 0
              ? $t('dashboard.nodeList.needsAttention', {count: attentionCount})
              : $t('dashboard.nodeList.allClear')
            }}
          </span>
          <span>{{ $t('dashboard.nodeList.abnormalFirst') }}</span>
        </div>

        <div class="node-health__grid">
          <button
            v-for="item in visibleNodes"
            :key="item.uuid"
            class="node-row"
            type="button"
            @click="goToNode(item)"
          >
            <span
              class="node-row__dot"
              :class="`node-row__dot--${getOnlineMeta(item).color}`"
            ></span>
            <span class="node-row__copy">
              <strong>{{ item.name }}</strong>
              <small>{{ item.auth_ip || $t('dashboard.nodeList.unauthenticated') }}</small>
            </span>
            <span
              class="node-row__badge"
              :class="`node-row__badge--${hasWarning(item) ? 'warning' : getOnlineMeta(item).color}`"
            >
              {{ hasWarning(item) ? getWarningMeta(item).text : getOnlineMeta(item).text }}
            </span>
          </button>

          <button
            v-if="hiddenCount > 0"
            class="node-row node-row--more"
            type="button"
            @click="goToStatus('')"
          >
            <v-icon icon="mdi-dots-horizontal" size="18"/>
            <span>{{ $t('dashboard.nodeList.hiddenCount', {count: hiddenCount}) }}</span>
          </button>
        </div>
      </div>
    </template>

    <not-data illustration="no-nodes" v-else/>
  </div>
</template>

<style scoped>
.node-health {
  display: grid;
  grid-template-columns: 172px minmax(0, 1fr);
  gap: 12px;
  min-height: 126px;
}

.node-health__score {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  min-height: 126px;
  padding: 14px;
  border: 0;
  border-radius: 8px;
  background: rgba(var(--v-theme-success), 0.1);
  color: rgb(var(--v-theme-on-surface));
  cursor: pointer;
  text-align: left;
}

.node-health__score--warning {
  background: rgba(var(--v-theme-warning), 0.12);
}

.node-health__score--error {
  background: rgba(var(--v-theme-error), 0.1);
}

.node-health__score-label {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  font-weight: 700;
}

.node-health__score strong {
  margin: 7px 0 4px;
  color: rgb(var(--v-theme-success));
  font-size: 36px;
  font-weight: 850;
  letter-spacing: 0;
  line-height: 1;
}

.node-health__score--warning strong {
  color: rgb(var(--v-theme-warning));
}

.node-health__score--error strong {
  color: rgb(var(--v-theme-error));
}

.node-health__score > span:last-child {
  color: rgba(var(--v-theme-on-surface), 0.66);
  font-size: 12px;
  font-weight: 600;
}

.node-health__content {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.node-health__summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.node-health__summary-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 30px;
  min-width: 0;
  padding: 0 9px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.1));
  border-radius: 7px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.72);
  cursor: pointer;
  font-size: 12px;
  font-weight: 650;
}

.node-health__summary-item strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 15px;
  line-height: 1;
}

.node-health__summary-item--success strong {
  color: rgb(var(--v-theme-success));
}

.node-health__summary-item--warning strong {
  color: rgb(var(--v-theme-warning));
}

.node-health__summary-item--error strong {
  color: rgb(var(--v-theme-error));
}

.node-health__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-size: 12px;
  font-weight: 650;
  line-height: 18px;
}

.node-health__meta span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-health__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  min-height: 74px;
  overflow: hidden;
}

.node-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  height: 34px;
  min-width: 0;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: rgba(var(--v-theme-surface-variant), 0.2);
  color: rgb(var(--v-theme-on-surface));
  cursor: pointer;
  text-align: left;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.node-row:hover,
.node-health__summary-item:hover {
  border-color: rgba(var(--v-theme-primary), 0.32);
  background: rgba(var(--v-theme-primary), 0.08);
}

.node-row__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.42);
}

.node-row__dot--success {
  background: #10b981;
}

.node-row__dot--warning {
  background: #f59e0b;
}

.node-row__dot--error {
  background: #ef4444;
}

.node-row__copy {
  display: grid;
  min-width: 0;
}

.node-row__copy strong,
.node-row__copy small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-row__copy strong {
  font-size: 13px;
  font-weight: 750;
  line-height: 16px;
}

.node-row__copy small {
  color: rgba(var(--v-theme-on-surface), 0.54);
  font-size: 11px;
  line-height: 14px;
}

.node-row__badge {
  max-width: 74px;
  overflow: hidden;
  padding: 2px 6px;
  border-radius: 999px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 11px;
  font-weight: 700;
  line-height: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-row__badge--success {
  background: rgba(var(--v-theme-success), 0.12);
  color: rgb(var(--v-theme-success));
}

.node-row__badge--warning {
  background: rgba(var(--v-theme-warning), 0.14);
  color: rgb(var(--v-theme-warning));
}

.node-row__badge--error {
  background: rgba(var(--v-theme-error), 0.12);
  color: rgb(var(--v-theme-error));
}

.node-row--more {
  display: inline-flex;
  justify-content: center;
  color: rgba(var(--v-theme-primary), 0.9);
  font-size: 12px;
  font-weight: 750;
}

.node-health .tenon-skeleton-block {
  background: rgba(var(--v-theme-on-surface), 0.07);
  pointer-events: none;
}

.node-health__placeholder {
  width: 72%;
  height: 14px;
}

@media (max-width: 960px) {
  .node-health {
    grid-template-columns: 150px minmax(0, 1fr);
  }
}

@media (max-width: 680px) {
  .node-health {
    grid-template-columns: 1fr;
  }

  .node-health__score {
    min-height: 96px;
  }

  .node-health__grid {
    grid-template-columns: 1fr;
    max-height: 154px;
  }
}
</style>
