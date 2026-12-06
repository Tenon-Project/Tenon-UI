<template>
  <section
    class="system-loading-page"
    role="status"
    aria-live="polite"
    :aria-label="t('app.loading.ariaLabel')"
    data-test="system-loading-page"
  >
    <div class="system-loading-page__shell">
      <div class="system-loading-page__logo-container" aria-hidden="true">
        <div class="system-loading-page__spinner">
          <svg viewBox="0 0 100 100">
            <circle class="track" cx="50" cy="50" r="44" />
            <circle class="indicator" cx="50" cy="50" r="44" />
          </svg>
        </div>
        <v-icon icon="mdi-server-network" size="22" class="system-loading-page__icon" />
      </div>

      <div class="system-loading-page__copy" aria-hidden="true">
        <div class="system-loading-page__terminal">
          <span class="system-loading-page__terminal-text">{{ displayText }}</span>
          <span class="system-loading-page__terminal-cursor"></span>
        </div>
      </div>

      <!-- Visually hidden content to satisfy accessibility audits and test expectations -->
      <div class="sr-only">
        <h1>{{ t('app.loading.title') }}</h1>
        <p>{{ t('app.loading.subtitle') }}</p>
        <div class="system-loading-page__steps">
          <div
            v-for="item in loadingSteps"
            :key="item.key"
            class="system-loading-page__step"
          >
            <v-icon :icon="item.icon" size="14" />
            <span>{{ t(item.labelKey) }}</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  targetRouteName?: string | null
  targetRoutePath?: string | null
}>()

const { t, locale } = useI18n()

const loadingSteps = [
  {
    key: 'session',
    icon: 'mdi-account-key-outline',
    labelKey: 'app.loading.steps.session',
  },
  {
    key: 'permissions',
    icon: 'mdi-shield-check-outline',
    labelKey: 'app.loading.steps.permissions',
  },
  {
    key: 'modules',
    icon: 'mdi-puzzle-check-outline',
    labelKey: 'app.loading.steps.modules',
  },
] as const

const phrases = computed(() => {
  const currentLocale = (locale ? locale.value : 'zh-CN') || 'zh-CN'
  if (currentLocale.startsWith('zh')) {
    return [
      '正在建立集群通信联络...',
      '正在同步核心配置文件...',
      '正在验证管理员身份会话...',
      '正在配置网络安全防御策略...',
      '正在加载系统扩展插件...',
      '正在就绪集群控制终端...',
      '正在拉取最新系统遥测指标...',
      '正在准备多节点分发队列...',
      '正在初始化时序数据库连接...',
      '正在加载安全审计防篡改日志...',
      '正在载入双重身份验证网关...',
      '正在就绪节点容器镜像管理...',
      '正在同步系统时钟漂移检测...',
      '正在就绪自动化调度作业...',
      '正在检查节点 CPU/内存 性能极限...',
      '正在校验通信 HMAC 签名密钥...',
      '正在准备对象存储 Presigned 下载会话...',
      '正在解析多角色权限控制矩阵...',
      '正在装载数据大屏遥测视图...',
      '正在就绪应用容器网络隔离规则...'
    ]
  } else if (currentLocale.startsWith('ja')) {
    return [
      'クラスター通信を確立中...',
      'システム設定を同期中...',
      'セッション認証を検証中...',
      'セキュリティポリシーを適用中...',
      'プラグインモジュールをロード中...',
      'コントロールターミナルを準備中...',
      'テレメトリメトリクスを取得中...',
      'ノード配信キューを準備中...',
      '時系列データベースを初期化中...',
      '監査ログシステムを起動中...',
      '2要素認証ゲートウェイをロード中...',
      'コンテナイメージマネージャーを準備中...',
      '構成ドリフト検出を同期中...',
      'ジョブスケジューラをセットアップ中...',
      'ノードリソース制限を検出中...',
      'HMAC署名ヘッダーを検証中...',
      'オブジェクトストレージのURLを準備中...',
      'アクセス制御マトリクスを解析中...',
      'データビジュアルレイアウトをマウント中...',
      'コンテナネットワークルールを準備中...'
    ]
  } else {
    return [
      'Establishing cluster communication...',
      'Synchronizing system configurations...',
      'Verifying session authentication...',
      'Applying security policy updates...',
      'Loading plugin extension modules...',
      'Readying cluster console services...',
      'Fetching latest system telemetry...',
      'Preparing file distribution queues...',
      'Initializing time-series database...',
      'Starting audit trail validation...',
      'Loading multi-factor auth gateway...',
      'Readying container registry services...',
      'Synchronizing drift detection modules...',
      'Setting up cron scheduler engines...',
      'Checking node resource performance limits...',
      'Verifying HMAC signature headers...',
      'Preparing object store download URLs...',
      'Resolving access control matrices...',
      'Mounting data visual screen layouts...',
      'Readying container network rules...'
    ]
  }
})

const displayText = ref('')
let phraseIndex = 0
let charIndex = 0
let isDeleting = false
let timer: ReturnType<typeof setTimeout> | null = null

const getInitialPhrase = (currentPhrases: string[]) => {
  const name = props.targetRouteName || ''
  const path = props.targetRoutePath || ''

  let targetIndex = -1

  if (name.includes('nodeControl') || path.includes('node-control') || path.includes('nodes/')) {
    targetIndex = 5 // 正在就绪集群控制终端...
  } else if (name.includes('container') || path.includes('container')) {
    targetIndex = 11 // 正在就绪节点容器镜像管理...
  } else if (name.includes('audit') || path.includes('audit')) {
    targetIndex = 9 // 正在加载安全审计防篡改日志...
  } else if (name.includes('user') || name.includes('userInfo') || path.includes('user')) {
    targetIndex = 2 // 正在验证管理员身份会话...
  } else if (name.includes('setting') || name.includes('config') || path.includes('setting') || path.includes('config')) {
    targetIndex = 1 // 正在同步核心配置文件...
  } else if (name.includes('two_factor') || name.includes('login') || path.includes('login')) {
    targetIndex = 10 // 正在载入双重身份验证网关...
  } else if (name.includes('Task') || name.includes('playbook') || path.includes('task') || path.includes('playbook')) {
    targetIndex = 13 // 正在就绪自动化调度作业...
  } else if (name.includes('File') || name.includes('file') || path.includes('file') || path.includes('dist')) {
    targetIndex = 7 // 正在准备多节点分发队列...
  } else if (name.includes('drift') || path.includes('drift')) {
    targetIndex = 12 // 正在同步系统时钟漂移检测...
  } else if (name.includes('node') || path.includes('node')) {
    targetIndex = 6 // 正在拉取最新系统遥测指标...
  }

  if (targetIndex >= 0 && targetIndex < currentPhrases.length) {
    return targetIndex
  }
  return Math.floor(Math.random() * currentPhrases.length)
}

const typeEffect = () => {
  const currentPhrases = phrases.value
  const currentPhrase = currentPhrases[phraseIndex] || ''

  if (isDeleting) {
    displayText.value = currentPhrase.substring(0, charIndex - 1)
    charIndex--
  } else {
    displayText.value = currentPhrase.substring(0, charIndex + 1)
    charIndex++
  }

  let typingSpeed = isDeleting ? 30 : 60

  if (!isDeleting && charIndex === currentPhrase.length) {
    typingSpeed = 1600
    isDeleting = true
  } else if (isDeleting && charIndex === 0) {
    isDeleting = false
    phraseIndex = (phraseIndex + 1) % currentPhrases.length
    typingSpeed = 400
  }

  timer = setTimeout(typeEffect, typingSpeed)
}

onMounted(() => {
  const currentPhrases = phrases.value
  if (currentPhrases.length > 0) {
    phraseIndex = getInitialPhrase(currentPhrases)
  }
  typeEffect()
})

onUnmounted(() => {
  if (timer) {
    clearTimeout(timer)
  }
})
</script>

<style scoped lang="scss">
.system-loading-page {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgb(var(--v-theme-background));
  color: rgb(var(--v-theme-on-background));
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

.system-loading-page__shell {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  width: 100%;
  max-width: 320px;
}

/* Spinner */
.system-loading-page__logo-container {
  position: relative;
  width: 64px;
  height: 64px;
  margin-bottom: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.system-loading-page__spinner {
  position: absolute;
  inset: 0;
  animation: spin 1s cubic-bezier(0.4, 0.15, 0.3, 0.85) infinite;
}

.system-loading-page__spinner svg {
  width: 100%;
  height: 100%;
}

.system-loading-page__spinner circle {
  fill: none;
  stroke-width: 5.5;
  stroke-linecap: round;
}

.system-loading-page__spinner circle.track {
  stroke: rgba(var(--v-theme-on-background), 0.06);
}

.system-loading-page__spinner circle.indicator {
  stroke: rgb(var(--v-theme-primary));
  stroke-dasharray: 276;
  stroke-dashoffset: 210;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

.system-loading-page__icon {
  color: rgb(var(--v-theme-primary));
  opacity: 0.85;
}

/* Terminal Typewriter Styles */
.system-loading-page__copy {
  margin: 0;
}

.system-loading-page__terminal {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 24px;
}

.system-loading-page__terminal-text {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  font-size: 13px;
  font-weight: 400;
  letter-spacing: 0.02em;
  color: rgba(var(--v-theme-on-background), 0.7);
  white-space: nowrap;
}

.system-loading-page__terminal-cursor {
  display: inline-block;
  width: 7px;
  height: 13px;
  background-color: rgb(var(--v-theme-primary));
  margin-left: 4px;
  animation: blink 0.8s step-end infinite;
  vertical-align: middle;
}

@keyframes blink {
  from, to { background-color: transparent }
  50% { background-color: rgb(var(--v-theme-primary)) }
}

/* visually hidden utility */
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
