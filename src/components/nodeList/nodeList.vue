<template>
  <div class="tenon-crossfade-container">
    <Transition name="tenon-crossfade">
      <div v-if="loading && nodeList.length === 0" key="loading" class="node-list-loading">
        <AppSkeleton
          v-if="displayMode === 'AdvancedView'"
          variant="table"
          :rows="6"
          :columns="12"
          :column-widths="advancedColumnWidths"
          selectable
        />
        <AppSkeleton
          v-else
          variant="node-cards"
          :rows="6"
        />
      </div>
      <simple-view
        v-else-if="displayMode !== 'AdvancedView' && nodeList.length > 0"
        key="simple"
        :node-list="nodeList"
        @action:reset_token="args => $emit('action:reset_token', args)"
        @action:del_node="args => $emit('action:del_node', args)"
        @action:click_tag="args => $emit('action:click_tag', args)"
        @action:click_status="args => $emit('action:click_status', args)"
        @action:edit="args => $emit('action:edit', args)"
        @action:quick_detail="args => $emit('action:quick_detail', args)"
      />
      <advanced-view
        v-else-if="displayMode === 'AdvancedView' && nodeList.length > 0"
        key="advanced"
        :node-list="nodeList"
        @action:reset_token="args => $emit('action:reset_token', args)"
        @action:del_node="args => $emit('action:del_node', args)"
        @action:click_tag="args => $emit('action:click_tag', args)"
        @action:click_status="args => $emit('action:click_status', args)"
        @action:edit="args => $emit('action:edit', args)"
        @action:quick_detail="args => $emit('action:quick_detail', args)"
        @action:batch_delete="args => $emit('action:batch_delete', args)"
        @action:batch_upgrade="args => $emit('action:batch_upgrade', args)"
      />
      <AppEmptyState
        v-else
        key="empty"
        class="sm-panel"
        :illustration="hasActiveFilters ? 'no-search-results' : 'no-nodes'"
        :title="$t(hasActiveFilters ? 'node.list.empty.filteredTitle' : 'node.list.empty.noNodesTitle')"
        :description="$t(hasActiveFilters ? 'node.list.empty.filteredText' : 'node.list.empty.noNodesText')"
      >
        <template #actions>
          <v-btn
            v-if="hasActiveFilters"
            color="primary"
            prepend-icon="mdi-filter-remove-outline"
            variant="tonal"
            @click="$emit('action:clear_filters')"
          >
            {{ $t('node.list.empty.clearFilters') }}
          </v-btn>
          <v-btn
            v-else
            v-permission="'node.create'"
            color="primary"
            prepend-icon="mdi-plus"
            variant="flat"
            @click="$emit('action:add_node')"
          >
            {{ $t('node.list.add') }}
          </v-btn>
        </template>
      </AppEmptyState>
    </Transition>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'

import SimpleView from "@/components/nodeList/viewMode/simpleView.vue";
import AdvancedView from "@/components/nodeList/viewMode/advancedView.vue";
import AppSkeleton from "@/components/common/AppSkeleton.vue";
import AppEmptyState from "@/components/common/AppEmptyState.vue";

export default defineComponent({
  name: 'NodeList',
  components: {AdvancedView, SimpleView, AppSkeleton, AppEmptyState},
  data: () => ({
    // 与 advancedView.vue 12 列实际列宽（选择框、名称、状态、分组、主机名、平台、CPU、内存、GPU、标签、更新、操作）对齐
    advancedColumnWidths: [
      '48px',
      'minmax(150px, 1.5fr)',
      '96px',
      '110px',
      '120px',
      '110px',
      '84px',
      '84px',
      '96px',
      '110px',
      '110px',
      '120px',
    ],
  }),
  props: {
    nodeList: {
      type: Array,
      required: true
    },
    displayMode: {
      type: String,
      required: true
    },
    loading: {
      type: Boolean,
      default: false
    },
    hasActiveFilters: {
      type: Boolean,
      default: false
    }
  },
  emits: ['action:del_node', 'action:reset_token', 'action:edit', 'action:click_tag', 'action:click_status', 'action:quick_detail', 'action:add_node', 'action:clear_filters', 'action:batch_delete', 'action:batch_upgrade']
})
</script>

<style scoped>
.node-list-loading {
  min-height: 240px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.node-list-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 12px;
  min-height: 320px;
  padding: 28px;
  border: 1px dashed rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: 8px;
  background: rgba(var(--v-theme-surface-variant), 0.16);
  color: rgba(var(--v-theme-on-surface), 0.68);
  text-align: center;
}

.node-list-empty__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  border: 1px solid rgba(var(--v-theme-primary), 0.2);
  border-radius: 8px;
  background: rgba(var(--v-theme-primary), 0.09);
  color: rgb(var(--v-theme-primary));
}

.node-list-empty h2 {
  margin: 0;
  color: rgb(var(--v-theme-on-surface));
  font-size: 20px;
  font-weight: 750;
  letter-spacing: 0;
  line-height: 1.3;
}

.node-list-empty p {
  max-width: 430px;
  margin: 0;
  font-size: 14px;
  line-height: 1.65;
}

.node-list-empty__actions {
  display: flex;
  justify-content: center;
  margin-top: 2px;
}

.node-list-empty__actions .v-btn {
  border-radius: 8px;
  letter-spacing: 0;
}

@media screen and (max-width: 520px) {
  .node-list-empty {
    min-height: 260px;
    padding: 22px 16px;
  }
}
</style>
