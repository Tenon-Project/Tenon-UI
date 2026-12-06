<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
export default defineComponent({
  name: 'DashboardToolbar',
  props: {
    configs: {
      type: Array,
      default: () => [],
    },
    activeId: {
      type: Number,
      default: 0,
    },
    maxConfigs: {
      type: Number,
      default: 3,
    },
    editMode: {
      type: Boolean,
      default: false,
    },
    dirty: {
      type: Boolean,
      default: false,
    },
    saving: {
      type: Boolean,
      default: false,
    },
    loading: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['select-config', 'new-config', 'rename-config', 'delete-config', 'reset-layout', 'toggle-edit', 'save', 'refresh-data', 'open-screen'],
  computed: {
    activeConfig() {
      return this.configs.find(item => item.id === this.activeId) || this.configs[0] || {}
    },
    canCreate() {
      return this.configs.length < this.maxConfigs
    },
  },
})
</script>

<template>
  <header class="dashboard-toolbar" :class="{ 'dashboard-toolbar--edit': editMode }">
    <div class="dashboard-toolbar__title">
      <h1>{{ editMode ? $t('dashboard.customizer.mode.edit') : $t('dashboard.customizer.mode.view') }}</h1>
      <span v-if="activeConfig?.name" class="dashboard-toolbar__active-name">
        {{ activeConfig.name }}
      </span>
    </div>

    <div class="dashboard-toolbar__controls">
      <v-select
        :model-value="activeId"
        :items="configs"
        class="dashboard-toolbar__select"
        density="compact"
        hide-details
        item-title="name"
        item-value="id"
        :aria-label="$t('dashboard.customizer.fields.config')"
        prepend-inner-icon="mdi-view-dashboard-outline"
        variant="outlined"
        @update:model-value="$emit('select-config', $event)"
      />

      <v-btn
        :color="editMode ? 'success' : 'primary'"
        class="dashboard-toolbar__mode-btn"
        variant="tonal"
        @click="$emit('toggle-edit')"
      >
        <v-icon :icon="editMode ? 'mdi-eye-outline' : 'mdi-tune-variant'" size="18" />
        <span>{{ editMode ? $t('dashboard.customizer.actions.viewMode') : $t('dashboard.customizer.actions.editLayout') }}</span>
      </v-btn>

      <v-btn
        v-if="editMode || dirty"
        color="primary"
        class="dashboard-toolbar__save-btn"
        variant="flat"
        :disabled="!dirty || saving"
        :loading="saving"
        @click="$emit('save')"
      >
        <v-icon icon="mdi-content-save-outline" size="18" />
        <span>{{ $t('common.actions.save') }}</span>
        <v-tooltip activator="parent" location="top">{{ $t('common.actions.saveChanges') }}</v-tooltip>
      </v-btn>

      <v-btn
        v-if="!editMode"
        class="dashboard-toolbar__icon-btn"
        variant="text"
        :loading="loading"
        :aria-label="$t('dashboard.customizer.actions.refreshData')"
        @click="$emit('refresh-data')"
      >
        <v-icon icon="mdi-refresh" size="18" />
        <v-tooltip activator="parent" location="top">{{ $t('dashboard.customizer.actions.refreshData') }}</v-tooltip>
      </v-btn>

      <v-btn
        v-if="!editMode"
        v-permission="'screen.read'"
        class="dashboard-toolbar__icon-btn"
        variant="text"
        :aria-label="$t('dashboard.actions.dataScreen')"
        @click="$emit('open-screen')"
      >
        <v-icon icon="mdi-monitor-dashboard" size="18" />
        <v-tooltip activator="parent" location="top">{{ $t('dashboard.actions.dataScreen') }}</v-tooltip>
      </v-btn>

      <v-menu v-if="editMode" location="bottom end">
        <template #activator="{ props: menuProps }">
          <v-btn
            v-bind="menuProps"
            class="dashboard-toolbar__icon-btn"
            icon="mdi-dots-horizontal"
            variant="text"
            aria-label="更多编辑操作"
          />
        </template>
        <v-list density="compact" min-width="210">
          <v-list-item
            prepend-icon="mdi-plus"
            :disabled="!canCreate"
            :title="$t('dashboard.customizer.actions.new')"
            @click="$emit('new-config')"
          />
          <v-list-item
            prepend-icon="mdi-pencil-outline"
            :title="$t('dashboard.customizer.actions.rename')"
            @click="$emit('rename-config')"
          />
          <v-list-item
            prepend-icon="mdi-delete-outline"
            :disabled="configs.length <= 1"
            :title="$t('dashboard.customizer.actions.delete')"
            @click="$emit('delete-config')"
          />
          <v-divider />
          <v-list-item
            prepend-icon="mdi-backup-restore"
            :title="$t('dashboard.customizer.actions.reset')"
            @click="$emit('reset-layout')"
          />
          <v-list-item
            prepend-icon="mdi-refresh"
            :title="$t('dashboard.customizer.actions.refreshData')"
            @click="$emit('refresh-data')"
          />
        </v-list>
      </v-menu>
    </div>

    <v-chip
      v-if="dirty"
      class="dashboard-toolbar__dirty"
      color="warning"
      prepend-icon="mdi-content-save-alert-outline"
      size="small"
      variant="tonal"
    >
      {{ $t('dashboard.customizer.status.unsaved') }}
    </v-chip>
  </header>
</template>

<style scoped>
.dashboard-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  padding: 2px 0 10px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
}

.dashboard-toolbar--edit .dashboard-toolbar__title h1 {
  color: rgb(var(--v-theme-primary));
}

.dashboard-toolbar__title {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.dashboard-toolbar__title h1 {
  margin: 0;
  overflow: hidden;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: 0;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-toolbar__active-name {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(var(--v-theme-primary), 0.08);
  color: rgb(var(--v-theme-primary));
  overflow: hidden;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dashboard-toolbar__controls {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
}

.dashboard-toolbar__select {
  flex: 1 1 180px;
  min-width: 148px;
  max-width: 220px;
}

.dashboard-toolbar__icon-btn {
  width: 36px;
  min-width: 36px;
  height: 36px;
  border-radius: 6px !important;
}

.dashboard-toolbar__mode-btn,
.dashboard-toolbar__save-btn {
  flex: 0 0 auto;
  gap: 6px;
  min-height: 36px;
  min-width: 0;
  padding: 0 12px;
  border-radius: 6px !important;
  letter-spacing: 0;
}

.dashboard-toolbar__mode-btn span,
.dashboard-toolbar__save-btn span {
  font-weight: 600;
}

.dashboard-toolbar__mode-btn .v-icon {
  transition: transform 0.3s ease;
}

.dashboard-toolbar--edit .dashboard-toolbar__mode-btn .v-icon {
  transform: rotate(180deg);
}

.dashboard-toolbar__dirty {
  border-radius: 8px !important;
}

@media (max-width: 900px) {
  .dashboard-toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .dashboard-toolbar__controls {
    flex-wrap: wrap;
    justify-content: flex-start;
  }

  .dashboard-toolbar__select {
    flex: 1 1 240px;
    max-width: none;
  }

  .dashboard-toolbar__dirty {
    justify-self: start;
  }
}

@media (max-width: 560px) {
  .dashboard-toolbar__title h1 {
    font-size: 21px;
  }

  .dashboard-toolbar__controls {
    align-items: center;
  }

  .dashboard-toolbar__select {
    flex-basis: 100%;
    min-width: 0;
  }

  .dashboard-toolbar__mode-btn,
  .dashboard-toolbar__save-btn {
    width: auto;
    padding-inline: 10px;
  }

}
</style>
