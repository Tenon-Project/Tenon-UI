<script lang="ts">
import { defineComponent } from 'vue'
import InputTag from "@/components/input/inputTag.vue";
import SelectNodeGroup from "@/components/input/selectNodeGroup.vue";
import SelectAuthRestrictionsMethod from "@/components/input/selectAuthRestrictionsMethod.vue";
import UploadFiles from "@/components/input/uploadFiles.vue";
import message from "@/scripts/utils/message";
import node_manager from "@/shared/api/node_manager";
import {
  batchNodeInstallApi,
  type NodeBatchInstallNodeItem,
  type NodeBatchInstallTaskResult,
  type NodeInstallSshPayload,
} from "@/shared/api/node_install";
import {createDefaultSafeConfig, SAFE_CONFIG_GROUPS, FILE_MANAGER_ROOT_OPTION, DOCKER_SAFE_CONFIG_OPTIONS} from "@/scripts/node/nodeConfig";
import type {NodeSafeConfig, SafeConfigGroup} from "@/scripts/node/nodeConfig";
import { apiNodesPath } from "@/shared/api/paths";
import { withDownloadTicket } from "@/shared/realtime/client";
import { collectOperationTwoFactorCode } from "@/shared/two-factor/operationGate";

type ImportRow = [string, string[], string | null, string | null, boolean, string | null, string | null]

interface ImportResultState {
  datas: ImportRow[]
  errors: boolean[][]
  error_msgs: string[][]
}

interface SaveImportResponse {
  server_host?: string
  node_data_list?: Array<Record<string, unknown>>
  config_ticket?: string
  config_ticket_expires?: number
  node_count?: number
}

export default defineComponent({
  name: "add_node__multiple_mode",
  components: {UploadFiles, SelectAuthRestrictionsMethod, SelectNodeGroup, InputTag},
  data() {
    return {
      table_error: false,
      loading: false,
      results: {
        datas: [],
        errors: [],
        error_msgs: []
      } as ImportResultState,
      session: '',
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
      autoInstall: false,
      batchInstallResults: [] as NodeBatchInstallTaskResult[],
      batchInstalling: false,
      // SSH 模板：批量安装时用模板为每节点生成 SSH（机房同密码场景）
      sshTemplate: {
        hostPattern: '',   // 如 10.0.0.{n}，{n} 按行号从 startIp 替换
        startIp: 1,
        port: 22,
        username: 'root',
        authMethod: 'password',
        password: '',
        privateKey: '',
        passphrase: '',
        allowUnknownHost: false,
        saveCredential: true,
        enableDocker: false,
        provisionSshKey: true,
        autoElevateRoot: true,
      },
    }
  },
  computed: {
    importUploadBaseUrl() {
      return apiNodesPath('/import')
    }
  },
  emits: ['success', 'error', 'update:autoInstall'],
  methods: {
    async downloadTemplate() {
      try {
        const url = await withDownloadTicket(apiNodesPath('/import/template'))
        window.open(url, '_blank', 'noopener,noreferrer')
      } catch {
        message.showError(this, '下载失败')
      }
    },
    resetDockerWriteOptions() {
      DOCKER_SAFE_CONFIG_OPTIONS
        .filter(item => item.requires === 'docker_manager')
        .forEach(item => {
          this.safeConfig[item.key] = false
        })
    },
    render_data(data: { results: ImportResultState; error: boolean; session?: string }) {
      this.results = data.results
      this.table_error = data.error
      if (this.table_error) {
        return message.showWarning(this, this.$t('node.validation.tableHasErrors'), 5000)
      }
      this.session = data.session || ''
      message.showSuccess(this, this.$t('node.validation.tableValid'))
    },
    submit() {
      if (this.results.datas.length <= 0) {
        this.$emit('error')
        return message.showError(this, this.$t('node.validation.noImportRows'))
      }
      if (this.table_error) {
        this.$emit('error')
        return message.showError(this, this.$t('node.validation.uploadTableHasErrors'))
      }
      if (this.autoInstall) {
        return this.submitBatchInstall()
      }
      this.saveImport()
    },
    async saveImport() {
      const code = await collectOperationTwoFactorCode()
      if (code === null) {
        this.$emit('error')
        return
      }
      this.loading = true
      node_manager.save_import_node_list(this.results.datas, code).then(async response => {
        const data = await this.resolveImportConfigData(response.data as SaveImportResponse)
        node_manager.generate_node_config_pack(
          data?.server_host ? data.server_host : location.href,
          data.node_data_list || [],
          this.safeConfig,
          {
            t: this.$t,
            fileName: this.$t('node.create.configPackFileName')
          }
        )
        this.$emit("success")
      }).catch(() => {
        this.$emit('error')
      }).finally(() => {
        this.loading = false
      })
    },
    async resolveImportConfigData(data: SaveImportResponse): Promise<SaveImportResponse> {
      if (!data?.config_ticket) return data || {}
      const response = await node_manager.consume_import_node_config_ticket(data.config_ticket)
      return response.data as SaveImportResponse
    },
    async submitBatchInstall() {
      const tpl = this.sshTemplate
      if (!tpl.hostPattern) {
        this.$emit('error')
        return message.showError(this, this.$t('node.control.install.validation.hostRequired'))
      }
      if (tpl.authMethod === 'password' && !tpl.password) {
        this.$emit('error')
        return message.showError(this, this.$t('node.control.install.validation.passwordRequired'))
      }
      if (tpl.authMethod === 'private_key' && !tpl.privateKey.trim()) {
        this.$emit('error')
        return message.showError(this, this.$t('node.control.install.validation.privateKeyRequired'))
      }
      const code = await collectOperationTwoFactorCode()
      if (code === null) {
        this.$emit('error')
        return
      }
      const nodes: NodeBatchInstallNodeItem[] = this.results.datas.map((row, idx) => {
        const host = tpl.hostPattern.replace(/\{n\}/g, String(tpl.startIp + idx))
        const rawGroup = row[3]
        const groupId = rawGroup === null || rawGroup === '' ? null : Number(rawGroup)
        const ssh: NodeInstallSshPayload = {
          host,
          port: tpl.port,
          username: tpl.username,
          auth_method: tpl.authMethod as NodeInstallSshPayload['auth_method'],
        }
        if (tpl.authMethod === 'password') {
          ssh.password = tpl.password
        } else {
          ssh.private_key = tpl.privateKey
          if (tpl.passphrase) ssh.passphrase = tpl.passphrase
        }
        return {
          node_name: row[0],
          node_tags: row[1] || [],
          description: row[2] || '',
          node_group: Number.isFinite(groupId) ? groupId : null,
          ssh,
          allow_unknown_host: tpl.allowUnknownHost,
          save_credential: tpl.saveCredential,
          enable_docker: tpl.enableDocker,
          ...(tpl.provisionSshKey && (tpl.authMethod === 'password') ? { provision_ssh_key: true } : {}),
          auto_elevate_root: tpl.autoElevateRoot,
        }
      })
      this.batchInstalling = true
      batchNodeInstallApi({ code, nodes }).then(res => {
        this.batchInstalling = false
        const data = res.data
        if (data?.tasks) {
          this.batchInstallResults = data.tasks
        }
        this.$emit('success', { batch_install: true, tasks: data?.tasks || [] })
      }).catch(() => {
        this.batchInstalling = false
        this.$emit('error')
      })
    },
  },
  watch: {
    autoInstall(enabled: boolean) {
      this.$emit('update:autoInstall', enabled)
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
  <v-sheet class="multiple-node-sheet">
    <p class="download_template">
      <v-icon color="primary">mdi-download</v-icon>
      <a href="javascript:void(0)" @click="downloadTemplate">{{ $t('node.create.downloadTemplate') }}</a>
    </p>
    <v-expansion-panels v-if="!autoInstall" class="mb-4" variant="accordion" multiple>
      <v-expansion-panel
        v-for="group in allGroups"
        :key="group.key"
        :title="$t(group.labelKey)"
      >
        <v-expansion-panel-text>
          <v-row>
            <v-col
              v-for="item in group.options"
              :key="item.key"
              cols="12"
              md="6"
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
            </v-col>
            <v-col
              v-if="group.key === 'fileManager' && fileManagerRoot"
              cols="12"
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
            </v-col>
          </v-row>
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>
    <upload-files
      :label="$t('node.create.uploadList')"
      accept=".xlsx"
      auto_upload
      :base_url="importUploadBaseUrl"
      merge_path="merge"
      prepend_icon="mdi-table-arrow-up"
      :success_callback="render_data"
      hide_progress
    />
    <v-card class="pa-3" v-if="results.datas.length > 0" flat>
      <v-card-title class="bg-primary text-white pb-3 pt-4">
        {{ $t('node.create.parseResult') }}
      </v-card-title>
      <v-card-text class="pa-4 pt-6">
        <v-table class="overflow-auto" height="400px">
          <thead>
          <tr>
            <th class="text-left">
              #
            </th>
            <th class="text-left">
              {{ $t('node.fields.name') }}
            </th>
            <th class="text-left" style="max-width: 200px">
              {{ $t('node.fields.tags') }}
            </th>
            <th class="text-left" style="max-width: 200px">
              {{ $t('node.fields.description') }}
            </th>
            <th class="text-left">
              {{ $t('node.fields.group') }}
            </th>
            <th class="text-left">
              {{ $t('node.security.enable') }}
            </th>
            <th class="text-left">
              {{ $t('node.security.method') }}
            </th>
            <th class="text-left">
              {{ $t('node.security.value') }}
            </th>
          </tr>
          </thead>
          <tbody>
          <tr
            v-for="(item, index) in results.datas"
            :key="index"
          >
            <td>
              {{ index + 1 }}
            </td>
            <td>
              <p v-if="results.errors[index]?.[0]" class='error'>{{ results.error_msgs[index]?.[0] }}</p>
              <p v-else>{{ item[0] }}</p>
            </td>
            <td class="remarks">
              <p v-if="results.errors[index]?.[1]" class='error'>{{ results.error_msgs[index]?.[1] }}</p>
              <div v-else :title="item[1].join(', ')">
                <v-chip class="mx-1 my-1" color="primary" v-for="tag in item[1]" :key="tag">{{ tag }}</v-chip>
                <p v-if="!item[1]">{{ $t('node.fields.noValue') }}</p>
              </div>
            </td>
            <td class="remarks">
              <p v-if="results.errors[index]?.[2]" class='error'>{{ results.error_msgs[index]?.[2] }}</p>
              <p v-else :title="item[2] || undefined">{{ item[2] ? item[2] : $t('node.fields.noValue') }}</p>
            </td>
            <td>
              <p v-if="results.errors[index]?.[3]" class='error'>{{ results.error_msgs[index]?.[3] }}</p>
              <p v-else>{{ item[3] ? item[3] : $t('node.fields.notSelected') }}</p>
            </td>
            <td>
              <p v-if="results.errors[index]?.[4]" class='error'>{{ results.error_msgs[index]?.[4] }}</p>
              <v-checkbox v-else color="primary" v-model="item[4]" disabled hide-details/>
            </td>
            <td>
              <p v-if="results.errors[index]?.[5]" class='error'>{{ results.error_msgs[index]?.[5] }}</p>
              <p v-else>{{ item[5] ? item[5] : $t('node.fields.notSelected') }}</p>
            </td>
            <td>
              <p v-if="results.errors[index]?.[6]" class='error'>{{ results.error_msgs[index]?.[6] }}</p>
              <p v-else>{{ item[6] ? item[6] : $t('node.fields.notFilled') }}</p>
            </td>
          </tr>
          </tbody>
        </v-table>
      </v-card-text>
    </v-card>

    <!-- 批量自动安装 -->
    <v-card v-if="results.datas.length > 0" class="pa-3 mt-3" flat variant="outlined">
      <div class="d-flex align-center justify-space-between">
        <div>
          <p class="text-subtitle-2 mb-0">{{ $t('node.control.install.wizard.autoInstall') }}</p>
          <p class="text-caption text-medium-emphasis mb-0">{{ $t('node.control.install.wizard.autoInstallHint') }}</p>
        </div>
        <v-switch v-model="autoInstall" color="primary" hide-details density="compact" />
      </div>

      <div v-if="autoInstall" class="mt-3">
        <!-- SSH 模板（机房同密码场景，host 用 {n} 占位） -->
        <v-row dense>
          <v-col cols="12" md="6">
            <v-text-field v-model="sshTemplate.hostPattern" required density="comfortable" variant="outlined"
              :label="$t('node.control.install.form.host') + '（{n} = 序号）'" hide-details="auto"
              placeholder="10.0.0.{n}" />
          </v-col>
          <v-col cols="6" md="3">
            <v-text-field v-model.number="sshTemplate.startIp" density="comfortable" variant="outlined" type="number"
              :label="$t('node.control.install.wizard.batchStartIp')" hide-details="auto" />
          </v-col>
          <v-col cols="6" md="3">
            <v-text-field v-model.number="sshTemplate.port" required density="comfortable" variant="outlined" type="number"
              :label="$t('node.control.install.form.port')" hide-details="auto" />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-model="sshTemplate.username" required density="comfortable" variant="outlined"
              :label="$t('node.control.install.form.username')" hide-details="auto" />
          </v-col>
          <v-col cols="12" md="4">
            <v-select v-model="sshTemplate.authMethod" required density="comfortable" variant="outlined"
              :items="[
                { title: $t('node.control.install.authMethods.password'), value: 'password' },
                { title: $t('node.control.install.authMethods.privateKey'), value: 'private_key' },
              ]"
              :label="$t('node.control.install.form.authMethod')" hide-details="auto" />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field v-if="sshTemplate.authMethod === 'password'"
              v-model="sshTemplate.password" required type="password"
              density="comfortable" variant="outlined"
              :label="$t('node.control.install.form.password')" hide-details="auto" />
            <v-textarea v-else v-model="sshTemplate.privateKey" required
              density="comfortable" variant="outlined" rows="2"
              :label="$t('node.control.install.form.privateKey')" hide-details="auto" />
          </v-col>
          <v-col v-if="sshTemplate.authMethod === 'private_key'" cols="12" md="4">
            <v-text-field
              v-model="sshTemplate.passphrase"
              type="password"
              density="comfortable"
              variant="outlined"
              :label="$t('node.control.install.form.passphrase')"
              hide-details="auto"
            />
          </v-col>
        </v-row>
        <v-switch v-model="sshTemplate.saveCredential" color="primary" density="compact" hide-details inset
          :label="$t('node.control.install.form.saveCredential')" class="mt-2" />
        <v-switch v-model="sshTemplate.allowUnknownHost" density="compact" hide-details
          :label="$t('node.control.install.form.allowUnknownHost')" class="mt-1" />
        <v-switch v-model="sshTemplate.enableDocker" density="compact" hide-details
          :label="$t('node.control.install.wizard.enableDocker')" />
        <v-switch v-if="sshTemplate.authMethod === 'password'" v-model="sshTemplate.provisionSshKey"
          color="primary" density="compact" hide-details inset
          :label="$t('node.control.install.form.provisionSshKey')" />
        <v-switch v-model="sshTemplate.autoElevateRoot" density="compact" hide-details
          :label="$t('node.control.install.form.autoElevateRoot')"
          :hint="$t('node.control.install.form.autoElevateRootHint')" persistent-hint />
        <v-alert type="info" variant="tonal" density="compact" class="mt-2">
          {{ $t('node.control.install.wizard.batchPreview', { count: results.datas.length, example: sshTemplate.hostPattern.replace(/\{n\}/g, String(sshTemplate.startIp)) }) }}
        </v-alert>
        <v-progress-linear v-if="batchInstalling" indeterminate color="primary" class="mt-2" rounded />
      </div>
    </v-card>
  </v-sheet>
</template>

<style scoped>
.download_template {
  margin-bottom: 15px;
}

.error {
  color: red;
  text-decoration: underline red;
}

.remarks {
  max-width: 200px; /* 设置最大宽度 */
  white-space: nowrap; /* 禁止文本换行 */
  overflow: hidden; /* 隐藏溢出的内容 */
}

.safe-desc {
  color: rgba(var(--v-theme-on-surface), 0.62);
  font-size: 12px;
  line-height: 1.45;
  margin-left: 48px;
}

.multiple-node-sheet {
  width: 100%;
  min-width: 0;
}

.multiple-node-sheet :deep(.v-table__wrapper) {
  overflow-x: auto;
}

.multiple-node-sheet :deep(.v-table__wrapper > table) {
  min-width: 920px;
}

@media screen and (max-width: 600px) {
  .safe-desc {
    margin-left: 0;
  }
}
</style>
