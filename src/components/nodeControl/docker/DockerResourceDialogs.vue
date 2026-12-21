<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import CodeEditor from '@/components/editor/CodeEditor.vue'
import type { ImageChoice, RegistryAccountOption } from './types'

const pullDialog = defineModel<boolean>('pullDialog', { default: false })
const createContainerDialog = defineModel<boolean>('createContainerDialog', { default: false })
const composeDialog = defineModel<boolean>('composeDialog', { default: false })
const createNetworkDialog = defineModel<boolean>('createNetworkDialog', { default: false })
const createVolumeDialog = defineModel<boolean>('createVolumeDialog', { default: false })

const pullForm = defineModel<{ repository: string; tag: string; registry_account_id: number | null }>('pullForm', { required: true })
const containerForm = defineModel<{ image: string | ImageChoice | null; name: string; command: string; pull_missing: boolean }>('containerForm', { required: true })
const composeForm = defineModel<{ project: string; content: string }>('composeForm', { required: true })
const networkForm = defineModel<{ name: string; driver: string }>('networkForm', { required: true })
const volumeName = defineModel<string>('volumeName', { default: '' })

defineProps<{
  pullRegistryAccounts: RegistryAccountOption[]
  pullAccountsLoading: boolean
  imageOptions: ImageChoice[]
  imageChoicesLoading: boolean
}>()

const emit = defineEmits<{
  'pull-account-change': [accountId: number | null]
  'pull-image': []
  'create-container': []
  'save-compose': []
  'create-network': []
  'create-volume': []
}>()

const { t } = useI18n()

function handleComposeEdit(value: unknown): void {
  composeForm.value.content = String(value ?? '')
}
</script>

<template>
  <!-- 拉取镜像 -->
  <v-dialog v-model="pullDialog" max-width="480">
    <v-card :title="t('node.control.docker.dialogs.pullImage')">
      <v-card-text class="docker-dialog__body">
        <v-select
          v-model="pullForm.registry_account_id"
          :items="pullRegistryAccounts"
          item-title="name"
          item-value="id"
          :label="t('containerImages.registryAccount.selectAccount')"
          :placeholder="t('containerImages.registryAccount.selectAccountPlaceholder')"
          clearable
          :loading="pullAccountsLoading"
          @update:model-value="(val) => emit('pull-account-change', val)"
        />
        <v-text-field
          v-model="pullForm.repository"
          required
          hide-details="auto"
          :label="t('node.control.docker.fields.repository')"
          placeholder="nginx"
        />
        <v-text-field
          v-model="pullForm.tag"
          hide-details="auto"
          :label="t('node.control.docker.fields.tag')"
          placeholder="latest"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="pullDialog = false">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="tonal" :disabled="!pullForm.repository" @click="emit('pull-image')">
          {{ t('node.control.docker.actions.pull') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <!-- 创建容器 -->
  <v-dialog v-model="createContainerDialog" max-width="640">
    <v-card :title="t('node.control.docker.dialogs.createContainer')">
      <v-card-text class="docker-dialog__body">
        <v-combobox
          v-model="containerForm.image"
          required
          hide-details="auto"
          :items="imageOptions"
          :loading="imageChoicesLoading"
          item-title="title"
          item-value="value"
          :label="t('node.control.docker.fields.image')"
          :hint="t('node.control.docker.hints.imageSource')"
          persistent-hint
        >
          <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :subtitle="String(item.raw?.source || '')" />
          </template>
        </v-combobox>
        <v-text-field v-model="containerForm.name" :label="t('node.control.docker.fields.name')" hide-details="auto" />
        <v-text-field v-model="containerForm.command" :label="t('node.control.docker.fields.command')" hide-details="auto" />
        <v-switch
          v-model="containerForm.pull_missing"
          color="primary"
          density="compact"
          :label="t('node.control.docker.hints.pullMissing')"
          hide-details
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="createContainerDialog = false">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="tonal" @click="emit('create-container')">
          {{ t('node.control.docker.actions.create') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <!-- Compose 编辑 -->
  <v-dialog v-model="composeDialog" max-width="900">
    <v-card :title="t('node.control.docker.dialogs.composeProject')">
      <v-card-text class="docker-dialog__body">
        <v-text-field
          v-model="composeForm.project"
          required
          hide-details="auto"
          :label="t('node.control.docker.fields.projectName')"
        />
        <CodeEditor
          :model-value="composeForm.content"
          language="yaml"
          schema-id="docker-compose"
          :height="400"
          hide-label
          @update:model-value="handleComposeEdit"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="composeDialog = false">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="tonal" @click="emit('save-compose')">
          {{ t('node.control.docker.actions.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <!-- 创建网络 -->
  <v-dialog v-model="createNetworkDialog" max-width="480">
    <v-card :title="t('node.control.docker.dialogs.createNetwork')">
      <v-card-text class="docker-dialog__body">
        <v-text-field v-model="networkForm.name" required hide-details="auto" :label="t('node.control.docker.fields.name')" />
        <v-text-field v-model="networkForm.driver" hide-details="auto" :label="t('node.control.docker.fields.driver')" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="createNetworkDialog = false">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="tonal" :disabled="!networkForm.name" @click="emit('create-network')">
          {{ t('node.control.docker.actions.create') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <!-- 创建存储卷 -->
  <v-dialog v-model="createVolumeDialog" max-width="480">
    <v-card :title="t('node.control.docker.dialogs.createVolume')">
      <v-card-text class="docker-dialog__body">
        <v-text-field v-model="volumeName" hide-details="auto" :label="t('node.control.docker.fields.name')" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="createVolumeDialog = false">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="tonal" :disabled="!volumeName" @click="emit('create-volume')">
          {{ t('node.control.docker.actions.create') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.docker-dialog__body {
  display: grid;
  gap: 14px;
}
</style>
