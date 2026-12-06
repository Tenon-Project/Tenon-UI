<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import {
  clearPluginDumpsApi,
  deletePluginDumpApi,
  downloadPluginDumpApi,
  getPluginDumpDetailApi,
  getPluginLogsApi,
  listPluginDumpsApi,
} from "@/shared/api/plugins"
import message from "@/scripts/utils/message"
import { showRequestError } from "@/scripts/utils/apiError"
import { displayBrowserDateTime } from "@/shared/time/datetime"

export default defineComponent({
  name: "PluginLogsDialog",
  props: {
    modelValue: { type: Boolean, default: false },
    pluginId: { type: String, default: null },
    pluginName: { type: String, default: '' },
  },
  emits: ['update:modelValue'],
  data() {
    return {
      activeTab: 'logs',
      loading: false,
      logs: [],
      selectedLevel: '',
      dumpsLoading: false,
      dumps: [],
      detailLoading: false,
      selectedDumpId: '',
      selectedDump: null,
      deletingDumpId: '',
      clearingDumps: false,
    }
  },
  computed: {
    levelOptions() {
      return [
        { title: this.$t('plugin.logs.allLevels'), value: '' },
        { title: 'DEBUG', value: 'DEBUG' },
        { title: 'INFO', value: 'INFO' },
        { title: 'WARNING', value: 'WARNING' },
        { title: 'ERROR', value: 'ERROR' },
      ]
    },
    formattedLogs() {
      return this.logs.map(item =>
        `${displayBrowserDateTime(item.timestamp, item.timestamp || '-')} | ${item.level} | ${item.source} - ${item.message}`
      ).join('\n')
    }
  },
  watch: {
    modelValue(val) {
      if (val && this.pluginId) {
        this.activeTab = 'logs'
        this.selectedDumpId = ''
        this.selectedDump = null
        this.loadLogs()
        this.loadDumps()
      }
    },
    selectedLevel() {
      if (this.modelValue && this.pluginId) {
        this.loadLogs()
      }
    }
  },
  methods: {
    formatTime(ts) {
      return displayBrowserDateTime(ts, ts || '-')
    },
    formatSize(bytes) {
      const n = Number(bytes || 0)
      if (n < 1024) return `${n} B`
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
      return `${(n / (1024 * 1024)).toFixed(2)} MB`
    },
    async loadLogs() {
      this.loading = true
      try {
        const res = await getPluginLogsApi(this.pluginId, 200, this.selectedLevel || undefined)
        this.logs = res.data || []
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.messages.logsLoadFailed'))
      } finally {
        this.loading = false
      }
    },
    async loadDumps() {
      this.dumpsLoading = true
      try {
        const res = await listPluginDumpsApi(this.pluginId, 50)
        this.dumps = res.data || []
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.logs.dumpsLoadFailed'))
      } finally {
        this.dumpsLoading = false
      }
    },
    async refreshCurrentTab() {
      if (this.activeTab === 'dumps') {
        await this.loadDumps()
        if (this.selectedDumpId) {
          await this.selectDump(this.selectedDumpId)
        }
      } else {
        await this.loadLogs()
      }
    },
    async selectDump(dumpId) {
      if (!dumpId) return
      this.selectedDumpId = dumpId
      this.detailLoading = true
      try {
        const res = await getPluginDumpDetailApi(this.pluginId, dumpId)
        this.selectedDump = res.data || null
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.logs.dumpDetailLoadFailed'))
      } finally {
        this.detailLoading = false
      }
    },
    async downloadDump(dumpId) {
      try {
        const res = await downloadPluginDumpApi(this.pluginId, dumpId)
        const blob = res instanceof Blob
          ? res
          : new Blob([typeof res === 'string' ? res : JSON.stringify(res, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${this.pluginId}-${dumpId}.json`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(url)
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.logs.dumpDownloadFailed'))
      }
    },
    async deleteDump(dumpId) {
      this.deletingDumpId = dumpId
      try {
        await deletePluginDumpApi(this.pluginId, dumpId)
        this.dumps = this.dumps.filter(item => item.dump_id !== dumpId)
        if (this.selectedDumpId === dumpId) {
          this.selectedDumpId = ''
          this.selectedDump = null
        }
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.logs.dumpDeleteFailed'))
      } finally {
        this.deletingDumpId = ''
      }
    },
    async clearAllDumps() {
      this.clearingDumps = true
      try {
        await clearPluginDumpsApi(this.pluginId)
        this.dumps = []
        this.selectedDumpId = ''
        this.selectedDump = null
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.logs.dumpsClearFailed'))
      } finally {
        this.clearingDumps = false
      }
    }
  }
})
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    max-width="1080"
    scrollable
  >
    <v-card>
      <v-card-title class="d-flex align-center">
        <v-icon size="20" color="primary" class="mr-2">mdi-text-box-search-outline</v-icon>
        <span>{{ $t('plugin.logs.title', {name: pluginName}) }}</span>
        <v-spacer/>
        <v-btn
          icon
          variant="text"
          size="small"
          rounded="lg"
          :loading="activeTab === 'logs' ? loading : dumpsLoading"
          @click="refreshCurrentTab"
        >
          <v-icon size="18">mdi-refresh</v-icon>
        </v-btn>
        <v-btn icon variant="text" size="small" rounded="lg" :aria-label="$t('common.actions.close')" @click="$emit('update:modelValue', false)">
          <v-icon size="18">mdi-close</v-icon>
        </v-btn>
      </v-card-title>

      <v-tabs v-model="activeTab" density="compact" color="primary" class="px-4">
        <v-tab value="logs">
          <v-icon size="16" class="mr-1">mdi-text-box-outline</v-icon>
          {{ $t('plugin.logs.tabLogs') }}
        </v-tab>
        <v-tab value="dumps">
          <v-icon size="16" class="mr-1">mdi-bug-outline</v-icon>
          {{ $t('plugin.logs.tabDumps') }}
          <v-chip v-if="dumps.length > 0" size="x-small" color="error" variant="tonal" class="ml-2">
            {{ dumps.length }}
          </v-chip>
        </v-tab>
      </v-tabs>
      <v-divider/>

      <v-card-text>
        <v-window v-model="activeTab">
          <v-window-item value="logs">
            <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-3">
              <v-alert type="info" variant="tonal" density="compact" class="flex-grow-1 mb-0">
                {{ $t('plugin.logs.description') }}
              </v-alert>
              <v-select
                v-model="selectedLevel"
                :items="levelOptions"
                item-title="title"
                item-value="value"
                :label="$t('plugin.logs.levelFilter')"
                density="compact"
                variant="outlined"
                hide-details
                style="max-width: 170px; min-width: 140px;"
              />
            </div>

            <div v-if="loading" class="text-center py-6">
              <v-progress-circular indeterminate color="primary"/>
            </div>
            <div v-else-if="logs.length === 0" class="text-center py-6">
              <v-icon size="48" color="grey-lighten-1">mdi-text-box-remove-outline</v-icon>
              <div class="mt-2 text-grey">{{ $t('plugin.empty.noLogs') }}</div>
            </div>
            <pre v-else class="plugin-log-output">{{ formattedLogs }}</pre>
          </v-window-item>

          <v-window-item value="dumps">
            <div class="d-flex align-center justify-space-between mb-3 ga-2">
              <v-alert type="warning" variant="tonal" density="compact" class="flex-grow-1 mb-0">
                {{ $t('plugin.logs.dumpsDescription') }}
              </v-alert>
              <v-btn
                v-if="dumps.length > 0"
                color="error"
                variant="tonal"
                size="small"
                :loading="clearingDumps"
                @click="clearAllDumps"
              >
                <v-icon size="16" class="mr-1">mdi-delete-sweep-outline</v-icon>
                {{ $t('plugin.logs.clearDumps') }}
              </v-btn>
            </div>

            <div v-if="dumpsLoading" class="text-center py-6">
              <v-progress-circular indeterminate color="primary"/>
            </div>
            <div v-else-if="dumps.length === 0" class="text-center py-6">
              <v-icon size="48" color="grey-lighten-1">mdi-check-circle-outline</v-icon>
              <div class="mt-2 text-grey">{{ $t('plugin.logs.noDumps') }}</div>
            </div>
            <v-row v-else dense>
              <v-col cols="12" md="5">
                <v-list density="compact" lines="three" class="dump-list border rounded">
                  <v-list-item
                    v-for="item in dumps"
                    :key="item.dump_id"
                    :active="selectedDumpId === item.dump_id"
                    color="primary"
                    @click="selectDump(item.dump_id)"
                  >
                    <v-list-item-title class="d-flex align-center ga-1 text-body-2 font-weight-medium">
                      <v-chip size="x-small" color="error" variant="flat">{{ item.error_type || 'Error' }}</v-chip>
                      <span class="text-truncate">{{ item.callable_name || item.phase }}</span>
                    </v-list-item-title>
                    <v-list-item-subtitle class="text-caption mt-1">
                      <div class="text-truncate">{{ item.error_message || '-' }}</div>
                      <div class="text-grey mt-1">
                        {{ formatTime(item.created_at) }} · {{ item.phase }} · {{ formatSize(item.size_bytes) }}
                      </div>
                    </v-list-item-subtitle>
                    <template #append>
                      <v-btn
                        icon
                        size="x-small"
                        variant="text"
                        :title="$t('plugin.logs.downloadDump')"
                        @click.stop="downloadDump(item.dump_id)"
                      >
                        <v-icon size="16">mdi-download</v-icon>
                      </v-btn>
                      <v-btn
                        icon
                        size="x-small"
                        variant="text"
                        color="error"
                        :loading="deletingDumpId === item.dump_id"
                        :title="$t('plugin.logs.deleteDump')"
                        @click.stop="deleteDump(item.dump_id)"
                      >
                        <v-icon size="16">mdi-delete-outline</v-icon>
                      </v-btn>
                    </template>
                  </v-list-item>
                </v-list>
              </v-col>

              <v-col cols="12" md="7">
                <div v-if="detailLoading" class="text-center py-8">
                  <v-progress-circular indeterminate color="primary"/>
                </div>
                <div v-else-if="!selectedDump" class="text-center py-8 text-grey">
                  {{ $t('plugin.logs.selectDumpHint') }}
                </div>
                <div v-else class="dump-detail">
                  <div class="d-flex align-center justify-space-between mb-2">
                    <div class="text-subtitle-2 font-weight-bold">
                      {{ selectedDump.error?.type }}: {{ selectedDump.error?.message }}
                    </div>
                    <v-btn size="x-small" variant="tonal" color="primary" @click="downloadDump(selectedDump.dump_id)">
                      <v-icon size="14" class="mr-1">mdi-download</v-icon>
                      JSON
                    </v-btn>
                  </div>

                  <div class="text-caption text-grey mb-2">
                    ID: {{ selectedDump.dump_id }} |
                    Phase: {{ selectedDump.trigger?.phase }} |
                    Callable: {{ selectedDump.trigger?.callable || '-' }} |
                    Version: {{ selectedDump.plugin?.version || '-' }}
                  </div>

                  <div class="text-caption font-weight-bold mb-1">Traceback</div>
                  <pre class="plugin-log-output dump-pre mb-3">{{ selectedDump.traceback?.formatted || '-' }}</pre>

                  <template v-if="selectedDump.traceback?.frames?.some(f => f.locals && Object.keys(f.locals).length)">
                    <div class="text-caption font-weight-bold mb-1">{{ $t('plugin.logs.frameLocals') }}</div>
                    <pre class="plugin-log-output dump-pre mb-3">{{ JSON.stringify(selectedDump.traceback.frames.filter(f => f.locals && Object.keys(f.locals).length).map(f => ({ file: f.filename, line: f.lineno, fn: f.function, locals: f.locals })), null, 2) }}</pre>
                  </template>

                  <template v-if="selectedDump.recent_logs?.length">
                    <div class="text-caption font-weight-bold mb-1">{{ $t('plugin.logs.recentLogs') }}</div>
                    <pre class="plugin-log-output dump-pre">{{ selectedDump.recent_logs.join('\n') }}</pre>
                  </template>
                </div>
              </v-col>
            </v-row>
          </v-window-item>
        </v-window>
      </v-card-text>

      <v-card-actions>
        <v-spacer/>
        <v-btn variant="text" @click="$emit('update:modelValue', false)">
          {{ $t('common.actions.close') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.plugin-log-output {
  max-height: 58vh;
  overflow: auto;
  padding: 12px;
  margin: 0;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.22);
  font-family: monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.dump-list {
  max-height: 58vh;
  overflow-y: auto;
}
.dump-detail {
  max-height: 58vh;
  overflow-y: auto;
}
.dump-pre {
  max-height: 220px;
}
</style>
