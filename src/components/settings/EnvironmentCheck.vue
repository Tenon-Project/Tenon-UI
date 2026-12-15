<script lang="ts">
/**
 * 本地环境检查页面。
 *
 * 检测面板运行所需的外部依赖（Python、pip、uv、Docker、Trivy、Redis），
 * 支持按需自动安装 uv / Trivy（有 root 权限时自动安装，无 root 时提示命令）。
 */
import { defineComponent, ref, onBeforeUnmount, onMounted } from 'vue'
import { checkEnvironment, installEnvironment, getInstallStatus } from '@/shared/api/setting'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppErrorState from '@/components/common/AppErrorState.vue'

interface EnvComponent {
  name: string
  installed: boolean
  version: string
  path: string
  detail: string
  can_auto_install: boolean
  category: string
  install_command?: string
  daemon_running?: boolean
}

interface EnvOS {
  id: string
  version_id: string
  is_root: string
  arch: string
  family: string
}

const COMPONENT_ICONS: Record<string, string> = {
  python3: 'mdi-language-python',
  pip3: 'mdi-package-variant',
  uv: 'mdi-package-variant-closed',
  docker: 'mdi-docker',
  trivy: 'mdi-shield-search',
  redis: 'mdi-database',
}

const COMPONENT_LABELS: Record<string, string> = {
  python3: 'Python',
  pip3: 'pip',
  uv: 'uv',
  docker: 'Docker',
  trivy: 'Trivy',
  redis: 'Redis',
}

export default defineComponent({
  name: 'EnvironmentCheck',
  components: { AppSkeleton, AppEmptyState, AppErrorState },
  setup() {
    const loading = ref(true)
    const loadFailed = ref(false)
    let requestId = 0
    const osInfo = ref<EnvOS | null>(null)
    const isRoot = ref(false)
    const components = ref<EnvComponent[]>([])
    const installing = ref<string>('')
    const installMessages = ref<Record<string, string>>({})
    const expandedCommands = ref<Set<string>>(new Set())
    let disposed = false
    let installSequence = 0
    let pollTimer: ReturnType<typeof setTimeout> | null = null
    let pollTimerResolve: ((shouldContinue: boolean) => void) | null = null

    const waitForPollDelay = (delayMs: number): Promise<boolean> => new Promise((resolve) => {
      pollTimerResolve = resolve
      pollTimer = setTimeout(() => {
        pollTimer = null
        const settle = pollTimerResolve
        pollTimerResolve = null
        settle?.(!disposed)
      }, delayMs)
    })

    const loadEnvironment = async () => {
      if (disposed) return
      const id = ++requestId
      loadFailed.value = false
      loading.value = true
      try {
        const res = await checkEnvironment()
        if (disposed || id !== requestId) return
        const data = res.data
        osInfo.value = data.os
        isRoot.value = data.is_root
        components.value = data.components || []
      } catch {
        if (!disposed && id === requestId) loadFailed.value = true
      } finally {
        if (!disposed && id === requestId) loading.value = false
      }
    }

    const handleInstall = async (component: string) => {
      if (installing.value) return
      const currentInstall = ++installSequence
      installing.value = component
      installMessages.value[component] = '安装中...'
      try {
        const res = await installEnvironment(component)
        const data = res.data
        if (data.task_id) {
          installMessages.value[component] = '安装中（后台执行）...'
          for (let i = 0; i < 30; i++) {
            if (!(await waitForPollDelay(3000)) || currentInstall !== installSequence) return
            const statusRes = await getInstallStatus(data.task_id)
            if (disposed || currentInstall !== installSequence) return
            const statusData = statusRes.data
            if (statusData?.status === 'ok') {
              const result = statusData.result || {}
              if (result.success) {
                installMessages.value[component] = `✅ ${result.message}`
              } else {
                installMessages.value[component] = `❌ ${result.message}`
                if (result.command) {
                  installMessages.value[component] += `\n手动安装命令: ${result.command}`
                }
              }
              break
            }
          }
          if (!disposed && currentInstall === installSequence) await loadEnvironment()
        } else if (data.success !== undefined) {
          if (data.success) {
            installMessages.value[component] = `✅ ${data.message}`
          } else {
            installMessages.value[component] = `❌ ${data.message}`
          }
          if (!disposed && currentInstall === installSequence) await loadEnvironment()
        }
      } catch (e) {
        console.error('环境安装请求失败', e)
        if (!disposed && currentInstall === installSequence) {
          installMessages.value[component] = '❌ 安装请求失败，请稍后重试'
        }
      } finally {
        if (!disposed && currentInstall === installSequence) installing.value = ''
      }
    }

    const toggleCommand = (name: string) => {
      if (expandedCommands.value.has(name)) {
        expandedCommands.value.delete(name)
      } else {
        expandedCommands.value.add(name)
      }
    }

    const copyToClipboard = (text: string) => {
      navigator.clipboard.writeText(text).then(() => {
        // 可加 toast 提示
      })
    }

    onMounted(() => {
      loadEnvironment()
    })

    onBeforeUnmount(() => {
      disposed = true
      installSequence += 1
      if (pollTimer !== null) {
        clearTimeout(pollTimer)
        pollTimer = null
      }
      const settlePoll = pollTimerResolve
      pollTimerResolve = null
      settlePoll?.(false)
    })

    return {
      loading,
      loadFailed,
      osInfo,
      isRoot,
      components,
      installing,
      installMessages,
      expandedCommands,
      COMPONENT_ICONS,
      COMPONENT_LABELS,
      loadEnvironment,
      handleInstall,
      toggleCommand,
      copyToClipboard,
    }
  },
})
</script>

<template>
  <section class="sm-page environment-check">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon" aria-hidden="true">
          <v-icon icon="mdi-test-tube" size="24" />
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">本地环境检查</h1>
          <div v-if="osInfo" class="text-body-2 text-medium-emphasis mt-1">
            系统: {{ osInfo.id }} {{ osInfo.version_id }} | 架构: {{ osInfo.arch }}
            <v-chip size="x-small" variant="tonal" :color="isRoot ? 'success' : 'warning'" class="ml-2">
              {{ isRoot ? 'root 权限' : '非 root' }}
            </v-chip>
          </div>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn variant="tonal" color="primary" prepend-icon="mdi-refresh" :loading="loading" @click="loadEnvironment">
          重新检测
        </v-btn>
      </div>
    </header>

    <v-alert v-if="loadFailed && components.length" type="warning" density="compact" variant="tonal">
      重新检测失败，当前显示上次检测结果。
    </v-alert>
    <section class="sm-panel tenon-crossfade-container">
      <Transition name="tenon-crossfade">
        <div v-if="loading && !components.length" key="loading" class="pa-4">
          <AppSkeleton variant="table" :rows="5" :columns="6" />
        </div>
        <AppErrorState v-else-if="loadFailed && !components.length" key="error" compact @retry="loadEnvironment" />

        <AppEmptyState
          v-else-if="!components.length"
          key="empty"
          icon="mdi-package-variant-closed"
          title="暂无可显示的组件检查结果"
          compact
        />

        <v-table v-else key="table" class="sm-list-table">
        <thead>
          <tr>
            <th>组件</th>
            <th>状态</th>
            <th>版本</th>
            <th>路径</th>
            <th>说明</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="comp in components" :key="comp.name">
            <td>
              <div class="d-flex align-center gap-2">
                <v-icon size="20">{{ COMPONENT_ICONS[comp.name] || 'mdi-package' }}</v-icon>
                <span class="font-weight-medium">{{ COMPONENT_LABELS[comp.name] || comp.name }}</span>
              </div>
            </td>
            <td>
              <v-chip
                size="small"
                :color="comp.installed ? 'success' : 'error'"
                variant="tonal"
              >
                <v-icon start size="16">
                  {{ comp.installed ? 'mdi-check-circle' : 'mdi-close-circle' }}
                </v-icon>
                {{ comp.installed ? '已安装' : '未安装' }}
              </v-chip>
              <v-chip
                v-if="comp.name === 'docker' && comp.installed && comp.daemon_running === false"
                size="x-small"
                color="warning"
                variant="outlined"
                class="ml-1"
              >
                daemon 未运行
              </v-chip>
            </td>
            <td>
              <span class="font-monospace">{{ comp.version || '-' }}</span>
            </td>
            <td>
              <span class="font-monospace text-medium-emphasis environment-check__path">
                {{ comp.path || '-' }}
              </span>
            </td>
            <td>
              <span class="text-body-2">{{ comp.detail }}</span>
              <div v-if="installMessages[comp.name]" class="mt-1 environment-check__install-msg">
                {{ installMessages[comp.name] }}
              </div>
              <div
                v-if="expandedCommands.has(comp.name) && comp.install_command"
                class="mt-2 command-block"
                @click="copyToClipboard(comp.install_command)"
              >
                <v-icon size="14" class="mr-1">mdi-content-copy</v-icon>
                <code>{{ comp.install_command }}</code>
              </div>
            </td>
            <td>
              <div v-if="!comp.installed" class="d-flex flex-column gap-1">
                <v-btn
                  v-if="comp.can_auto_install"
                  size="small"
                  color="primary"
                  variant="flat"
                  :loading="installing === comp.name"
                  @click="handleInstall(comp.name)"
                >
                  <v-icon start size="16">mdi-download</v-icon>
                  {{ isRoot ? '自动安装' : '尝试安装' }}
                </v-btn>
                <v-btn
                  v-if="comp.install_command"
                  size="x-small"
                  variant="text"
                  @click="toggleCommand(comp.name)"
                >
                  {{ expandedCommands.has(comp.name) ? '隐藏命令' : '查看安装命令' }}
                </v-btn>
              </div>
              <v-icon v-else color="success">mdi-check</v-icon>
            </td>
          </tr>
        </tbody>
      </v-table>
      </Transition>
    </section>
  </section>
</template>

<style scoped>
.gap-2 {
  gap: 8px;
}

.gap-1 {
  gap: 4px;
}

.environment-check__empty {
  align-items: center;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 40px 20px;
  text-align: center;
}

.environment-check__path {
  font-size: 12px;
  word-break: break-all;
}

.environment-check__install-msg {
  font-size: 12px;
  white-space: pre-line;
}

.font-monospace {
  font-family: 'Menlo', 'Monaco', monospace;
  font-size: 13px;
}

.command-block {
  align-items: center;
  background: rgba(var(--v-theme-surface-variant), 0.45);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity));
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  gap: 6px;
  max-width: 420px;
  padding: 6px 10px;
}

.command-block code {
  color: rgb(var(--v-theme-on-surface));
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.command-block:hover {
  background: rgba(var(--v-theme-surface-variant), 0.72);
}
</style>
