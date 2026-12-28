<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import NotData from "@/components/emptyState/notData.vue";
import terminal_command_audit from "@/shared/api/audit/terminal_command_audit";
import { displayBrowserDateTime } from '@/shared/time/datetime'
import TerminalSessionReplay from "@/components/audit/TerminalSessionReplay.vue";

export default defineComponent({
  name: "TerminalCommandAudit",
  components: {NotData, TerminalSessionReplay},
  data() {
    return {
      open: null,
      active: {},
      data: [],
      model: null,
      replayDialog: false,
      replayNodeUuid: '',
      replaySessionUuid: '',
    }
  },
  methods: {
    async load_terminal_record(item) {
      const node_type = item?.node_type
      let response
      switch (node_type) {
        case "node_select":
          response = await terminal_command_audit.load_node_terminal_user_list(item.id)
          break
        case "user_select":
          response = await terminal_command_audit.load_user_terminal_session_list(
            item.id.node_uuid,
            item.id.user_id
          )
          break
        default:
          return true
      }
      const rows = Array.isArray(response?.data) ? response.data : []
      item.children.push(...rows.map((row) => row?.node_type === 'select_session'
        ? { ...row, name: displayBrowserDateTime(row.name, row.name || '-') }
        : row))
      return true
    },
    download_session() {
      const active = this.active[0]
      const node_uuid = active?.node_uuid
      const session_uuid = active?.session_uuid
      terminal_command_audit.open_download_session_window(node_uuid, session_uuid)
    },
    replay_session() {
      const active = this.active[0]
      this.replayNodeUuid = active?.node_uuid || ''
      this.replaySessionUuid = active?.session_uuid || ''
      this.replayDialog = true
    }
  },
  created() {
    terminal_command_audit.load_node_list().then(res => {this.data = res})
  },
  watch: {
    active(newVal) {
    }
  }
})
</script>

<template>
  <div class="audit-split-panel" data-testid="terminal-command-audit-panel">
    <aside class="audit-split-panel__sidebar">
      <v-treeview
        v-if="data.length > 0"
        v-model:activated="active"
        v-model:opened="open"
        :items="data"
        :load-children="load_terminal_record"
        density="compact"
        item-title="name"
        item-value="id"
        activatable
        open-on-click
        transition
        slim
        return-object
      >
        <template v-slot:prepend="{ item }">
          <v-icon v-if="item?.node_type === 'node_select'">
            mdi-server
          </v-icon>
          <v-icon v-if="item?.node_type === 'user_select'">
            mdi-account
          </v-icon>
          <v-icon v-if="item?.node_type === 'select_session'">
            mdi-console
          </v-icon>
        </template>
      </v-treeview>
      <div v-else class="audit-split-panel__sidebar-empty">
        <not-data illustration="no-audit-events" />
      </div>
    </aside>
    <section class="audit-split-panel__main">
      <div class="audit-split-panel__body">
        <div
          v-if="!active.length"
          class="audit-split-panel__placeholder text-medium-emphasis"
        >
          {{ $t('audit.empty.selectSession') }}
        </div>
        <div
          v-else-if="active.length > 0 && active[0]?.node_uuid && active[0]?.session_uuid"
          class="audit-split-panel__actions"
        >
          <v-icon size="64" color="primary">
            mdi-play-circle-outline
          </v-icon>
          <div class="d-flex flex-wrap justify-center gap-4">
            <v-btn color="primary" prepend-icon="mdi-play" @click="replay_session">
              录像回放
            </v-btn>
            <v-btn variant="outlined" prepend-icon="mdi-download" @click="download_session">
              下载录制
            </v-btn>
          </div>
        </div>
        <div
          v-else
          class="audit-split-panel__placeholder text-medium-emphasis"
        >
          {{ $t('audit.empty.selectSession') }}
        </div>
      </div>
    </section>

    <v-dialog
      v-model="replayDialog"
      fullscreen
      transition="dialog-bottom-transition"
    >
      <v-card>
        <v-toolbar dark color="primary">
          <v-btn icon dark @click="replayDialog = false">
            <v-icon>mdi-close</v-icon>
          </v-btn>
          <v-toolbar-title>终端录像回放 — {{ replaySessionUuid }}</v-toolbar-title>
        </v-toolbar>
        <v-card-text class="pa-0" style="height: calc(100% - 64px); overflow: hidden;">
          <TerminalSessionReplay
            v-if="replayDialog"
            :node-uuid="replayNodeUuid"
            :session-uuid="replaySessionUuid"
          />
        </v-card-text>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.audit-split-panel {
  display: grid;
  grid-template-columns: minmax(250px, 320px) minmax(0, 1fr);
  min-height: 420px;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  border-radius: var(--sm-radius, 8px);
  overflow: hidden;
  background: rgb(var(--v-theme-surface));
}

.audit-split-panel__sidebar {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-height: 620px;
  padding: 12px;
  border-inline-end: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  overflow: auto;
}

.audit-split-panel__sidebar-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 280px;
}

.audit-split-panel__main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.audit-split-panel__body {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 320px;
  padding: 24px;
}

.audit-split-panel__placeholder {
  font-size: 0.9375rem;
}

.audit-split-panel__actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
}

.gap-4 {
  gap: 12px;
}

@media (max-width: 960px) {
  .audit-split-panel {
    grid-template-columns: 1fr;
  }

  .audit-split-panel__sidebar {
    max-height: 280px;
    border-inline-end: none;
    border-bottom: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  }
}
</style>
