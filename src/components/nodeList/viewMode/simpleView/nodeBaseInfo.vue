<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import useClipboard from 'vue-clipboard3'
import message from "@/scripts/utils/message";

export default defineComponent({
  name: "nodeBaseInfo",
  props: {
    data: {
      type: Object,
      required: true,
    },
    uuid: {
      type: String,
      required: true
    }
  },
  emits: ['click:status'],
  computed: {
    cpuUsageValue() {
      return this.parsePercent(this.data.baseData.cpu_usage)
    },
    memoryUsageValue() {
      return this.parsePercent(this.data.baseData.memory_used)
    },
    cpuUsageText() {
      return this.data.baseData.online ? this.data.baseData.cpu_usage : this.$t('common.fields.unknown')
    },
    memoryUsageText() {
      return this.data.baseData.online ? this.data.baseData.memory_used : this.$t('common.fields.unknown')
    },
    cpuColor() {
      return this.usageColor(this.cpuUsageValue, 'primary')
    },
    memoryColor() {
      return this.usageColor(this.memoryUsageValue, 'info')
    },
  },
  methods: {
    parsePercent(value) {
      if (typeof value === 'number') return Math.min(Math.max(value, 0), 100)
      if (!value) return 0
      const number = Number(String(value).replace('%', ''))
      if (Number.isNaN(number)) return 0
      return Math.min(Math.max(number, 0), 100)
    },
    usageColor(value: number, normalColor: string) {
      if (!this.data.baseData.online) return 'grey'
      if (value >= 85) return 'error'
      if (value >= 70) return 'warning'
      return normalColor
    },
    async copy_node_uuid() {
      try {
        const {toClipboard} = useClipboard()
        await toClipboard(this.uuid)
        message.showSuccess(this, this.$t('node.list.messages.uuidCopied'), 1000)
      } catch (e) {
        message.showError(this, this.$t('node.list.messages.copyFailed'))
        console.error(e)
      }
    }
  }
})
</script>

<template>
  <section class="node-base-info">
    <div class="node-metrics">
      <div class="metric">
        <div class="metric__head">
          <span>{{ $t('node.list.baseInfo.cpuUsage') }}</span>
          <strong :class="`metric__value--${cpuColor}`">{{ cpuUsageText }}</strong>
        </div>
        <v-progress-linear
          :model-value="cpuUsageValue"
          :color="cpuColor"
          height="6"
          rounded
          bg-opacity="0.14"
        />
      </div>
      <div class="metric">
        <div class="metric__head">
          <span>{{ $t('node.list.baseInfo.memoryUsage') }}</span>
          <strong :class="`metric__value--${memoryColor}`">{{ memoryUsageText }}</strong>
        </div>
        <v-progress-linear
          :model-value="memoryUsageValue"
          :color="memoryColor"
          height="6"
          rounded
          bg-opacity="0.14"
        />
      </div>
    </div>

    <div class="node-facts">
      <div class="node-fact">
        <v-icon icon="mdi:mdi-laptop" size="13" />
        <span class="node-fact__label">{{ $t('node.list.baseInfo.platform') }}</span>
        <strong>{{ data.baseData.platform || '--' }}</strong>
      </div>
      <div class="node-fact" :title="$t('node.list.baseInfo.groupOwnerPermission')">
        <v-icon icon="mdi:mdi-server-network" size="13" />
        <span class="node-fact__label">{{ $t('node.list.baseInfo.group') }}</span>
        <strong>{{ data.group ? data.group : $t('common.fields.none') }}</strong>
      </div>
      <div class="node-fact">
        <v-icon icon="mdi:mdi-account-outline" size="13" />
        <span class="node-fact__label">{{ $t('node.list.baseInfo.ownerCreator') }}</span>
        <strong>{{ data.creator ? data.creator : $t('common.fields.unknown') }}</strong>
      </div>
    </div>

    <button
      class="node-uuid-copy"
      type="button"
      :title="$t('node.list.tooltips.copyToClipboard')"
      @click="copy_node_uuid()"
    >
      <v-icon icon="mdi:mdi-identifier" size="14"/>
      <span>{{ uuid }}</span>
      <v-icon icon="mdi:mdi-content-copy" size="13" class="node-uuid-copy__icon"/>
    </button>
  </section>
</template>

<style scoped>
.node-base-info {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.node-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.metric {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.metric__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--sm-muted);
  font-size: 11.5px;
}

.metric__head strong {
  color: rgb(var(--v-theme-on-surface));
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.metric__value--warning {
  color: rgb(var(--v-theme-warning)) !important;
}

.metric__value--error {
  color: rgb(var(--v-theme-error)) !important;
}

.node-facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 12px 14px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.node-fact {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.node-fact .v-icon {
  display: none;
}

.node-fact__label {
  color: var(--sm-muted);
  font-size: 12px;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.node-fact strong {
  color: rgb(var(--v-theme-on-surface));
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-uuid-copy {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: 34px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.025);
  color: var(--sm-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
  text-align: left;
  cursor: pointer;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.node-uuid-copy span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-uuid-copy__icon {
  opacity: 0.55;
  transition: opacity 0.15s ease;
}

.node-uuid-copy:hover {
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-primary));
}

.node-uuid-copy:hover .node-uuid-copy__icon {
  opacity: 1;
}

@media screen and (max-width: 480px) {
  .node-metrics {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .node-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
