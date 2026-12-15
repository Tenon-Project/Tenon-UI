<script lang="ts">
import { defineComponent } from 'vue'
import message from "@/scripts/utils/message";
import {
  buildNodeConfig,
  createDefaultSafeConfig,
  SAFE_CONFIG_GROUPS,
  FILE_MANAGER_ROOT_OPTION,
  DOCKER_SAFE_CONFIG_OPTIONS,
  downloadNodeConfigFile,
  resolveNodeServerConnection
} from "@/scripts/node/nodeConfig";
import type {NodeSafeConfig, SafeConfigGroup} from "@/scripts/node/nodeConfig";
import nodeManager from "@/shared/api/node_manager";
import {PollingClient} from "@/shared/polling";

export default defineComponent({
  name: "NodeConfigGuide",
  props: {
    flag: {
      type: Boolean,
      required: true
    },
    node: {
      type: Object,
      default: null
    },
    mode: {
      type: String,
      default: 'create' // 'create' | 'reset'
    }
  },
  emits: ['close'],
  data() {
    return {
      safeConfig: createDefaultSafeConfig() as NodeSafeConfig,
      allGroups: [
        ...SAFE_CONFIG_GROUPS,
        {
          key: 'docker',
          labelKey: 'node.safeConfig.groups.docker',
          options: DOCKER_SAFE_CONFIG_OPTIONS
        }
      ] as SafeConfigGroup[],
      fileManagerRoot: FILE_MANAGER_ROOT_OPTION,
      waitStarted: false,
      online: false,
      checkingOnline: false,
      detectedNodeUuid: '',
      onlinePoller: null as PollingClient | null,
    }
  },
  computed: {
    nodeData() {
      return this.node || {}
    },
    configText() {
      if (!this.nodeData?.token || !this.targetNodeUuid) return ''
      return buildNodeConfig(this.nodeData.server_host, {
        node_uuid: this.targetNodeUuid,
        node_name: this.nodeData.node_name,
        node_token: this.nodeData.token
      }, this.safeConfig, this.$t)
    },
    serverConnection() {
      if (!this.nodeData?.server_host) return null
      return resolveNodeServerConnection(this.nodeData.server_host)
    },
    targetNodeUuid() {
      return this.nodeData?.node_uuid || this.detectedNodeUuid || ''
    },
    onlineStatusColor() {
      if (this.online) return 'success'
      return this.waitStarted ? 'info' : 'default'
    },
    onlineStatusIcon() {
      if (this.online) return 'mdi-check-circle-outline'
      return this.waitStarted ? 'mdi-progress-clock' : 'mdi-lan-pending'
    }
  },
  methods: {
    resetDockerWriteOptions() {
      DOCKER_SAFE_CONFIG_OPTIONS
        .filter(item => item.requires === 'docker_manager')
        .forEach(item => {
          this.safeConfig[item.key] = false
        })
    },
    close() {
      this.stopOnlineWatch()
      this.$emit('close')
    },
    async copyConfig() {
      if (!this.configText) return
      try {
        await navigator.clipboard.writeText(this.configText)
        message.showSuccess(this, this.$t('node.configGuide.messages.copied'))
        this.startOnlineWatch()
      } catch (e) {
        message.showError(this, this.$t('node.configGuide.messages.copyFailed'))
      }
    },
    downloadConfig() {
      if (!this.configText) return
      downloadNodeConfigFile(this.nodeData.server_host, {
        node_uuid: this.targetNodeUuid,
        node_name: this.nodeData.node_name,
        node_token: this.nodeData.token
      }, this.safeConfig, this.$t)
      this.startOnlineWatch()
    },
    startOnlineWatch() {
      if (!this.nodeData?.node_name) return
      this.waitStarted = true
      this.checkNodeOnline()
      this.onlinePoller?.stop()
      this.onlinePoller = new PollingClient(
        async () => this.checkNodeOnline(),
        {
          interval: 3000,
          backoffMultiplier: 1.8,
          maxInterval: 30000,
          enabled: () => this.waitStarted && !this.online && document.visibilityState === 'visible',
        },
      )
      this.onlinePoller.start()
    },
    stopOnlineWatch() {
      this.onlinePoller?.stop()
      this.onlinePoller = null
    },
    async checkNodeOnline() {
      if (this.checkingOnline || this.online) return
      this.checkingOnline = true
      try {
        const res = await nodeManager.getNodeListApi({
          search: this.nodeData.node_name,
          page: 1,
          pageSize: 20,
        })
        const list = Array.isArray(res.data?.list) ? res.data.list : []
        const found = list.find((item: any) => (
          this.nodeData.node_uuid
            ? item.uuid === this.nodeData.node_uuid
            : item.name === this.nodeData.node_name
        ))
        if (found?.uuid) this.detectedNodeUuid = found.uuid
        if (found?.baseData?.online) {
          this.online = true
          this.stopOnlineWatch()
        }
      } finally {
        this.checkingOnline = false
      }
    },
    openNodeControl() {
      const uuid = this.targetNodeUuid
      if (!uuid) return
      this.close()
      this.$router.push({ name: 'nodeControl', hash: `#${uuid}` })
    }
  },
  beforeUnmount() {
    this.stopOnlineWatch()
  },
  watch: {
    flag(val) {
      if (val) {
        this.waitStarted = false
        this.online = false
        this.detectedNodeUuid = this.nodeData?.node_uuid || ''
      } else {
        this.stopOnlineWatch()
      }
    },
    'safeConfig.docker_manager'(enabled) {
      if (!enabled) this.resetDockerWriteOptions()
    },
    'safeConfig.file_manager'(enabled) {
      if (!enabled) {
        this.safeConfig.file_manager_read = false
        this.safeConfig.file_manager_write = false
        this.safeConfig.file_manager_delete = false
        this.safeConfig.file_manager_chmod = false
        this.safeConfig.file_manager_upload = false
        this.safeConfig.allow_custom_file_manager_root = false
        this.safeConfig.allow_file_manager_host_path = false
      }
    },
    'safeConfig.load_plugins'(enabled) {
      if (!enabled) {
        this.safeConfig.load_plugin_dependencies = false
        this.safeConfig.allow_plugin_sandbox_disable = false
      }
    }
  }
})
</script>

<template>
  <v-dialog
    :model-value="flag"
    max-width="980px"
    width="min(980px, calc(100vw - 24px))"
    persistent
    scrollable
  >
    <v-card class="node-config-guide">
      <v-card-title class="node-config-guide__title">
        <span>{{ $t('node.configGuide.title') }}</span>
        <v-btn icon="mdi-close" size="small" variant="text" rounded="lg" :aria-label="$t('common.actions.close')" @click="close"></v-btn>
      </v-card-title>

      <v-card-text class="node-config-guide__body">
        <v-alert type="success" variant="tonal" density="compact" rounded="lg" class="mb-4">
          {{ mode === 'reset' ? $t('node.configGuide.resetAlert') : $t('node.configGuide.createdAlert') }}
        </v-alert>

        <v-row>
          <v-col cols="12" md="5">
            <div class="guide-steps-card">
              <div class="guide-steps-card__title">{{ $t('node.configGuide.stepsTitle') }}</div>
              <ol class="guide-steps-list">
                <li class="guide-step">
                  <span class="guide-step__num">1</span>
                  <div class="guide-step__copy">
                    <strong>{{ $t('node.configGuide.steps.enterDirectory.title') }}</strong>
                    <span>{{ $t('node.configGuide.steps.enterDirectory.subtitle') }}</span>
                  </div>
                </li>
                <li class="guide-step">
                  <span class="guide-step__num">2</span>
                  <div class="guide-step__copy">
                    <strong>{{ $t('node.configGuide.steps.writeConfig.title') }}</strong>
                    <span>{{ $t('node.configGuide.steps.writeConfig.subtitle') }}</span>
                  </div>
                </li>
                <li class="guide-step">
                  <span class="guide-step__num">3</span>
                  <div class="guide-step__copy">
                    <strong>{{ $t('node.configGuide.steps.startClient.title') }}</strong>
                    <span>{{ $t('node.configGuide.steps.startClient.subtitle') }}</span>
                  </div>
                </li>
              </ol>
            </div>

            <dl class="guide-meta-card mt-4">
              <div class="guide-meta-row">
                <dt class="guide-key">{{ $t('node.configGuide.fields.nodeName') }}</dt>
                <dd class="guide-val">{{ nodeData.node_name || '--' }}</dd>
              </div>
              <div v-if="serverConnection" class="guide-meta-row">
                <dt class="guide-key">{{ $t('node.configGuide.fields.panelAddress') }}</dt>
                <dd class="guide-val">{{ serverConnection.server_host }}:{{ serverConnection.server_port }}</dd>
              </div>
              <div v-if="serverConnection" class="guide-meta-row">
                <dt class="guide-key">{{ $t('node.configGuide.fields.ssl') }}</dt>
                <dd class="guide-val">{{ serverConnection.enable_SSL ? $t('node.configGuide.status.enabled') : $t('node.configGuide.status.disabled') }}</dd>
              </div>
            </dl>

            <div
              class="online-watch-card mt-4"
              :class="online ? 'online-watch-card--success' : 'online-watch-card--info'"
            >
              <div class="online-watch-card__icon">
                <v-progress-circular
                  v-if="waitStarted && !online"
                  indeterminate
                  size="18"
                  width="2"
                  color="info"
                />
                <v-icon v-else :icon="onlineStatusIcon" size="20" />
              </div>
              <div class="online-watch">
                <div class="online-watch__title">
                  {{ online ? $t('node.configGuide.online.connected') : (waitStarted ? $t('node.configGuide.online.waiting') : $t('node.configGuide.online.ready')) }}
                </div>
                <div class="online-watch__text">
                  {{ online ? $t('node.configGuide.online.connectedHint') : (waitStarted ? $t('node.configGuide.online.waitingHint') : $t('node.configGuide.online.readyHint')) }}
                </div>
                <v-btn
                  v-if="online && targetNodeUuid"
                  class="mt-2 align-self-start"
                  size="small"
                  color="success"
                  variant="tonal"
                  rounded="lg"
                  prepend-icon="mdi-console"
                  @click="openNodeControl"
                >
                  {{ $t('node.configGuide.online.openControl') }}
                </v-btn>
              </div>
            </div>

            <v-divider class="my-4"/>

            <div class="safe-title">{{ $t('node.configGuide.safeTitle') }}</div>

            <v-expansion-panels variant="accordion" class="safe-groups" multiple>
              <v-expansion-panel
                v-for="group in allGroups"
                :key="group.key"
                :title="$t(group.labelKey)"
              >
                <v-expansion-panel-text>
                  <v-sheet class="safe-options" border rounded>
                    <div
                      v-for="item in group.options"
                      :key="item.key"
                      class="safe-option"
                    >
                      <v-switch
                        v-model="safeConfig[item.key]"
                        :label="$t(item.labelKey)"
                        :color="item.color"
                        :disabled="Boolean(item.requires && !safeConfig[item.requires])"
                        density="compact"
                        hide-details
                      />
                      <div class="safe-desc">{{ $t(item.descriptionKey) }}</div>
                    </div>
                    <div
                      v-if="group.key === 'fileManager' && fileManagerRoot"
                      class="safe-option"
                    >
                      <v-text-field
                        v-model="safeConfig[fileManagerRoot.key]"
                        :label="$t(fileManagerRoot.labelKey)"
                        :hint="$t(fileManagerRoot.descriptionKey)"
                        :disabled="Boolean(fileManagerRoot.requires && !safeConfig[fileManagerRoot.requires])"
                        density="comfortable"
                        variant="outlined"
                        persistent-hint
                      />
                    </div>
                  </v-sheet>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
          </v-col>

          <v-col cols="12" md="7">
            <div class="config-panel">
              <div class="config-header">
                <div class="config-header__title">
                  <v-icon icon="mdi-file-code-outline" size="17" />
                  <span>config.toml</span>
                </div>
                <div class="config-actions">
                  <v-btn
                    size="small"
                    variant="tonal"
                    rounded="lg"
                    prepend-icon="mdi-content-copy"
                    :disabled="!configText"
                    @click="copyConfig"
                  >
                    {{ $t('common.actions.copy') }}
                  </v-btn>
                  <v-btn
                    size="small"
                    color="primary"
                    variant="tonal"
                    rounded="lg"
                    prepend-icon="mdi-download"
                    :disabled="!configText"
                    @click="downloadConfig"
                  >
                    {{ $t('common.actions.download') }}
                  </v-btn>
                </div>
              </div>
              <pre v-if="configText" class="config-box">{{ configText }}</pre>
              <div v-else class="config-box config-box--empty">
                <v-icon icon="mdi-file-alert-outline" size="24" />
                <span>{{ $t('common.states.noData') }}</span>
              </div>
            </div>
          </v-col>
        </v-row>
      </v-card-text>

      <v-card-actions class="node-config-guide__actions">
        <v-spacer/>
        <v-btn color="primary" variant="flat" rounded="lg" @click="close">{{ $t('common.actions.complete') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.node-config-guide {
  border-radius: 10px;
  max-height: min(92vh, 900px);
  overflow: hidden;
}

.node-config-guide__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 48px;
  padding: 11px 18px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  font-size: 15.5px;
  font-weight: 650;
}

.node-config-guide__body {
  padding: 16px 18px;
}

.node-config-guide__actions {
  min-height: 48px;
  padding: 10px 18px;
  border-top: 1px solid rgba(var(--v-border-color), 0.12);
}

.guide-steps-card {
  padding: 14px;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 10px;
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.guide-steps-card__title {
  font-size: 12.5px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.62);
  margin-bottom: 10px;
}

.guide-steps-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.guide-step {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.guide-step__num {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 700;
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
  margin-top: 1px;
}

.guide-step__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.guide-step__copy strong {
  font-size: 13.5px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.35;
}

.guide-step__copy span {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  line-height: 1.45;
  word-break: break-word;
}

.guide-meta-card {
  margin: 0;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 10px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.guide-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 14px;
}

.guide-meta-row + .guide-meta-row {
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
}

.guide-key {
  flex-shrink: 0;
  white-space: nowrap;
  font-size: 12.5px;
  color: rgba(var(--v-theme-on-surface), 0.64);
}

.guide-val {
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 12.5px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
}

.online-watch-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid transparent;
}

.online-watch-card--info {
  background: rgba(var(--v-theme-info), 0.1);
  border-color: rgba(var(--v-theme-info), 0.22);
  color: rgb(var(--v-theme-info));
}

.online-watch-card--success {
  background: rgba(var(--v-theme-success), 0.1);
  border-color: rgba(var(--v-theme-success), 0.24);
  color: rgb(var(--v-theme-success));
}

.online-watch-card__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 2px;
}

.online-watch {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.online-watch__title {
  font-size: 13px;
  font-weight: 650;
  line-height: 1.35;
}

.online-watch__text {
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 12px;
  line-height: 1.45;
}

.config-panel {
  position: sticky;
  top: 0;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 10px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.config-header {
  align-items: center;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 14px;
  border-bottom: 1px solid rgba(var(--v-border-color), 0.12);
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.config-header__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 13px;
  font-weight: 650;
}

.config-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: flex-end;
}

.config-box {
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.88);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 12.5px;
  line-height: 1.6;
  margin: 0;
  min-height: 300px;
  max-height: 520px;
  overflow: auto;
  padding: 14px 16px;
  white-space: pre;
  scrollbar-width: thin;
  scrollbar-color: rgba(var(--v-theme-on-surface), 0.24) transparent;
}

.config-box--empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: rgba(var(--v-theme-on-surface), 0.48);
  font-family: inherit;
  font-size: 13px;
}

.safe-groups {
  margin-bottom: 4px;
}

.safe-groups :deep(.v-expansion-panel-text__wrapper) {
  padding: 8px 12px 12px;
}

.safe-title {
  color: rgba(var(--v-theme-on-surface), 0.78);
  font-size: 13.5px;
  font-weight: 600;
  margin-bottom: 8px;
}

.safe-options {
  padding: 6px 12px 10px;
}

.safe-option + .safe-option {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.safe-desc {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  line-height: 1.5;
  margin: -4px 0 10px 48px;
}
</style>
