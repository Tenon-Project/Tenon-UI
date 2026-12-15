<script lang="ts">
// @ts-nocheck
/**
 * 终端会话录像回放组件。
 *
 * 三栏布局：
 * - 主区域：xterm.js 终端回放 + 播放控制条（播放/暂停、进度条、倍速、时间显示、跳转）
 * - 右侧上：命令时间轴（每条命令的时间/内容/状态/风险等级标签）
 * - 右侧下：AI 审计摘要（操作摘要/关键事件/风险行为/处置建议/追问）
 */
import { defineComponent, ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from 'xterm-addon-fit'
import '@xterm/xterm/css/xterm.css'
import terminalReplayApi from '@/shared/api/audit/terminal_replay'
import { TerminalPlayer, type CastEvent } from '@/components/audit/TerminalPlayer'

interface TerminalCommand {
  id: string
  command: string
  timestamp: string
  elapsed_seconds: number
  danger_level: number
  risk_categories: string[]
  status: string
  sequence: number
}

interface AnalysisResult {
  summary: string
  key_events: Array<{
    elapsed: number
    command_seq: number
    type: string
    description: string
  }>
  risk_behaviors: Array<{
    elapsed: number
    command_seq: number
    type: string
    severity: string
    description: string
    impact: string
    recommendation: string
  }>
  overall_risk_level: string
  confidence: number
  is_inferred: boolean
}

const RISK_COLORS: Record<number, string> = {
  0: 'green',
  1: 'blue',
  2: 'orange',
  3: 'red',
  4: 'red',
}

const RISK_LABELS: Record<number, string> = {
  0: '安全',
  1: '低危',
  2: '中危',
  3: '高危',
  4: '严重',
}

const SEVERITY_COLORS: Record<string, string> = {
  low: 'blue',
  medium: 'orange',
  high: 'red',
  critical: 'red',
}

export default defineComponent({
  name: 'TerminalSessionReplay',
  props: {
    nodeUuid: { type: String, required: true },
    sessionUuid: { type: String, required: true },
  },
  emits: ['close'],
  setup(props) {
    const terminalEl = ref<HTMLElement | null>(null)
    const isPlaying = ref(false)
    const currentTime = ref(0)
    const totalDuration = ref(0)
    const playbackSpeed = ref(1)
    const commands = ref<TerminalCommand[]>([])
    const analysisResult = ref<AnalysisResult | null>(null)
    const analysisStatus = ref('pending')
    const activeCommandSeq = ref(0)
    const searchQuery = ref('')
    const riskFilter = ref<number | null>(null)
    const askQuestion = ref('')
    const askAnswer = ref('')
    const askLoading = ref(false)
    const loading = ref(true)
    const error = ref('')

    let terminal: Terminal | null = null
    let fitAddon: FitAddon | null = null
    let player: TerminalPlayer | null = null
    let disposed = false
    let analysisPollToken = 0
    let analysisPollTimer: ReturnType<typeof setTimeout> | null = null

    const waitForAnalysisPoll = (token: number): Promise<boolean> => new Promise((resolve) => {
      analysisPollTimer = setTimeout(() => {
        analysisPollTimer = null
        resolve(!disposed && token === analysisPollToken)
      }, 5000)
    })

    const filteredCommands = ref<TerminalCommand[]>([])
    const updateFilteredCommands = () => {
      let result = commands.value
      if (searchQuery.value) {
        const q = searchQuery.value.toLowerCase()
        result = result.filter((c) => c.command.toLowerCase().includes(q))
      }
      if (riskFilter.value !== null) {
        result = result.filter((c) => c.danger_level >= riskFilter.value)
      }
      filteredCommands.value = result
    }

    watch([searchQuery, riskFilter], updateFilteredCommands)

    const formatTime = (seconds: number): string => {
      const m = Math.floor(seconds / 60)
      const s = Math.floor(seconds % 60)
      return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
    }

    const togglePlay = () => {
      if (!player) return
      if (isPlaying.value) {
        player.pause()
        isPlaying.value = false
      } else {
        player.play()
        isPlaying.value = true
      }
    }

    const seekTo = (seconds: number) => {
      if (!player) return
      player.seek(seconds)
      currentTime.value = seconds
      updateActiveCommand()
    }

    const onSliderChange = (value: number) => {
      seekTo(value)
    }

    const changeSpeed = (speed: number) => {
      playbackSpeed.value = speed
      if (player) player.setSpeed(speed)
    }

    const jumpToCommand = (cmd: TerminalCommand) => {
      seekTo(cmd.elapsed_seconds)
    }

    const jumpToEvent = (elapsed: number) => {
      seekTo(elapsed)
    }

    const updateActiveCommand = () => {
      const t = currentTime.value
      let active = 0
      for (const cmd of commands.value) {
        if (cmd.elapsed_seconds <= t) {
          active = cmd.sequence
        } else {
          break
        }
      }
      if (active !== activeCommandSeq.value) {
        activeCommandSeq.value = active
        nextTick(() => {
          const el = document.querySelector(`.command-item[data-seq="${active}"]`)
          if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        })
      }
    }

    const submitAsk = async () => {
      if (!askQuestion.value.trim() || askLoading.value) return
      askLoading.value = true
      askAnswer.value = ''
      try {
        const res = await terminalReplayApi.askQuestion(
          props.nodeUuid,
          props.sessionUuid,
          askQuestion.value
        )
        if (!disposed) askAnswer.value = res.data?.answer || '无回答'
      } catch (e) {
        console.error('terminal replay follow-up failed', e)
        if (!disposed) askAnswer.value = '追问失败，请稍后重试'
      } finally {
        if (!disposed) askLoading.value = false
      }
    }

    const triggerAnalysis = async () => {
      if (analysisStatus.value === 'analyzing') return
      const pollToken = ++analysisPollToken
      try {
        await terminalReplayApi.triggerAnalysis(props.nodeUuid, props.sessionUuid)
        if (disposed || pollToken !== analysisPollToken) return
        analysisStatus.value = 'analyzing'
        const poll = async () => {
          for (let i = 0; i < 30; i++) {
            if (!(await waitForAnalysisPoll(pollToken))) return
            try {
              const res = await terminalReplayApi.getAnalysis(props.nodeUuid, props.sessionUuid)
              if (disposed || pollToken !== analysisPollToken) return
              const status = res.data?.analysis_status
              if (status === 'completed') {
                analysisResult.value = res.data.analysis_result
                analysisStatus.value = 'completed'
                return
              }
              if (status === 'failed') {
                analysisStatus.value = 'failed'
                return
              }
            } catch (e) {
              console.error('terminal replay analysis poll failed', e)
              if (!disposed && pollToken === analysisPollToken) analysisStatus.value = 'failed'
              return
            }
          }
        }
        void poll()
      } catch (e) {
        console.error('trigger analysis failed', e)
        if (!disposed && pollToken === analysisPollToken) analysisStatus.value = 'failed'
      }
    }

    onMounted(async () => {
      if (!terminalEl.value) return
      try {
        terminal = new Terminal({
          fontSize: 13,
          fontFamily: 'Menlo, Monaco, "Courier New", monospace',
          disableStdin: true,
          cursorBlink: false,
        })
        fitAddon = new FitAddon()
        terminal.loadAddon(fitAddon)
        terminal.open(terminalEl.value)
        fitAddon.fit()

        const [castRes, cmdRes, analysisRes] = await Promise.all([
          terminalReplayApi.getCast(props.nodeUuid, props.sessionUuid),
          terminalReplayApi.getCommands(props.nodeUuid, props.sessionUuid),
          terminalReplayApi.getAnalysis(props.nodeUuid, props.sessionUuid),
        ])

        if (disposed) return
        const castContent = castRes.cast || ''
        commands.value = (Array.isArray(cmdRes.items) ? cmdRes.items : []).map((c: any) => ({
          ...c,
          risk_categories: typeof c.risk_categories === 'string'
            ? JSON.parse(c.risk_categories) : (c.risk_categories || []),
        }))
        updateFilteredCommands()

        analysisResult.value = analysisRes.analysis_result || null
        analysisStatus.value = analysisRes.analysis_status || 'pending'

        player = new TerminalPlayer(terminal, castContent)
        totalDuration.value = player.duration
        player.onTimeUpdate((t) => {
          currentTime.value = t
          updateActiveCommand()
        })
        player.onEnded(() => {
          isPlaying.value = false
        })

        loading.value = false
      } catch (e: any) {
        console.error('terminal replay loading failed', e)
        if (!disposed) {
          error.value = '加载终端录制失败，请稍后重试'
          loading.value = false
        }
      }
    })

    onBeforeUnmount(() => {
      disposed = true
      analysisPollToken += 1
      if (analysisPollTimer !== null) {
        clearTimeout(analysisPollTimer)
        analysisPollTimer = null
      }
      if (player) player.destroy()
      if (terminal) terminal.dispose()
    })

    return {
      terminalEl,
      isPlaying,
      currentTime,
      totalDuration,
      playbackSpeed,
      commands,
      filteredCommands,
      analysisResult,
      analysisStatus,
      activeCommandSeq,
      searchQuery,
      riskFilter,
      askQuestion,
      askAnswer,
      askLoading,
      loading,
      error,
      RISK_COLORS,
      RISK_LABELS,
      SEVERITY_COLORS,
      formatTime,
      togglePlay,
      seekTo,
      onSliderChange,
      changeSpeed,
      jumpToCommand,
      jumpToEvent,
      submitAsk,
      triggerAnalysis,
    }
  },
})
</script>

<template>
  <div class="terminal-replay">
    <div v-if="loading" class="replay-loading">
      <v-progress-circular indeterminate size="64" />
      <p>加载终端录制中...</p>
    </div>

    <div v-else-if="error" class="replay-error">
      <v-alert type="error">{{ error }}</v-alert>
    </div>

    <div v-else class="replay-layout">
      <div class="replay-main">
        <div class="terminal-container" ref="terminalEl" />

        <div class="playback-controls">
          <v-btn icon size="small" @click="togglePlay">
            <v-icon>{{ isPlaying ? 'mdi-pause' : 'mdi-play' }}</v-icon>
          </v-btn>

          <span class="time-display">{{ formatTime(currentTime) }} / {{ formatTime(totalDuration) }}</span>

          <v-slider
            :model-value="currentTime"
            :max="totalDuration"
            :step="0.1"
            density="compact"
            hide-details
            class="progress-slider"
            @update:model-value="onSliderChange"
          />

          <v-select
            v-model="playbackSpeed"
            :items="[0.5, 1, 1.5, 2, 4]"
            density="compact"
            hide-details
            variant="outlined"
            style="max-width: 80px"
            @update:model-value="changeSpeed"
          />
          <span class="speed-label">x</span>
        </div>
      </div>

      <div class="replay-sidebar">
        <div class="command-timeline">
          <div class="sidebar-header">
            <h3>命令时间轴</h3>
            <v-chip size="x-small" color="primary">{{ commands.length }} 条</v-chip>
          </div>

          <div class="timeline-filters">
            <v-text-field
              v-model="searchQuery"
              density="compact"
              placeholder="搜索命令..."
              hide-details
              prepend-inner-icon="mdi-magnify"
              variant="outlined"
            />
            <v-select
              v-model="riskFilter"
              :items="[
                { title: '全部', value: null },
                { title: '低危+', value: 1 },
                { title: '中危+', value: 2 },
                { title: '高危+', value: 3 },
              ]"
              density="compact"
              hide-details
              variant="outlined"
              style="max-width: 120px"
            />
          </div>

          <div class="command-list">
            <div
              v-for="cmd in filteredCommands"
              :key="cmd.id"
              class="command-item"
              :class="{ active: cmd.sequence === activeCommandSeq }"
              :data-seq="cmd.sequence"
              @click="jumpToCommand(cmd)"
            >
              <div class="command-meta">
                <span class="command-time">{{ formatTime(cmd.elapsed_seconds) }}</span>
                <span class="command-seq">#{{ cmd.sequence }}</span>
                <v-chip
                  size="x-small"
                  :color="RISK_COLORS[cmd.danger_level] || 'grey'"
                  variant="flat"
                >
                  {{ RISK_LABELS[cmd.danger_level] || '未知' }}
                </v-chip>
              </div>
              <div class="command-text">{{ cmd.command }}</div>
              <div v-if="cmd.risk_categories?.length" class="command-categories">
                <v-chip
                  v-for="cat in cmd.risk_categories"
                  :key="cat"
                  size="x-small"
                  variant="outlined"
                >
                  {{ cat }}
                </v-chip>
              </div>
            </div>
            <div v-if="!filteredCommands.length" class="empty-commands">
              无匹配命令
            </div>
          </div>
        </div>

        <div class="ai-audit-panel">
          <div class="sidebar-header">
            <h3>AI 审计分析</h3>
            <v-chip
              v-if="analysisStatus === 'completed'"
              size="x-small"
              color="success"
            >已完成</v-chip>
            <v-chip
              v-else-if="analysisStatus === 'analyzing'"
              size="x-small"
              color="warning"
            >分析中</v-chip>
            <v-chip
              v-else-if="analysisStatus === 'failed'"
              size="x-small"
              color="error"
            >失败</v-chip>
            <v-chip v-else size="x-small" color="grey">待分析</v-chip>
          </div>

          <div v-if="analysisResult" class="analysis-content">
            <div class="analysis-section">
              <div class="section-title">操作摘要</div>
              <p class="analysis-summary">{{ analysisResult.summary }}</p>
              <div class="analysis-meta">
                <v-chip size="x-small" :color="SEVERITY_COLORS[analysisResult.overall_risk_level] || 'grey'">
                  风险: {{ analysisResult.overall_risk_level }}
                </v-chip>
                <span class="confidence">置信度: {{ Math.round((analysisResult.confidence || 0) * 100) }}%</span>
                <v-icon v-if="analysisResult.is_inferred" size="small" color="orange" title="含推断内容">
                  mdi-brain
                </v-icon>
              </div>
            </div>

            <div v-if="analysisResult.key_events?.length" class="analysis-section">
              <div class="section-title">关键事件</div>
              <div
                v-for="(event, i) in analysisResult.key_events"
                :key="i"
                class="event-item"
                @click="jumpToEvent(event.elapsed)"
              >
                <span class="event-time">{{ formatTime(event.elapsed) }}</span>
                <span class="event-type">{{ event.type }}</span>
                <span class="event-desc">{{ event.description }}</span>
                <span class="event-seq">#{{ event.command_seq }}</span>
              </div>
            </div>

            <div v-if="analysisResult.risk_behaviors?.length" class="analysis-section">
              <div class="section-title">风险行为</div>
              <div
                v-for="(risk, i) in analysisResult.risk_behaviors"
                :key="i"
                class="risk-item"
                @click="jumpToEvent(risk.elapsed)"
              >
                <div class="risk-header">
                  <v-chip size="x-small" :color="SEVERITY_COLORS[risk.severity] || 'grey'">
                    {{ risk.severity }}
                  </v-chip>
                  <span class="risk-type">{{ risk.type }}</span>
                  <span class="risk-seq">#{{ risk.command_seq }}</span>
                </div>
                <div class="risk-desc">{{ risk.description }}</div>
                <div class="risk-impact">影响: {{ risk.impact }}</div>
                <div class="risk-recommendation">建议: {{ risk.recommendation }}</div>
              </div>
            </div>
          </div>

          <div v-else class="analysis-empty">
            <p v-if="analysisStatus === 'pending'">等待自动分析或手动触发</p>
            <p v-else-if="analysisStatus === 'analyzing'">AI 正在分析中...</p>
            <p v-else-if="analysisStatus === 'failed'">分析失败，可重新触发</p>
            <v-btn
              v-if="analysisStatus !== 'analyzing'"
              size="small"
              color="primary"
              variant="outlined"
              @click="triggerAnalysis"
            >
              <v-icon start>mdi-robot</v-icon>
              {{ analysisStatus === 'completed' ? '重新分析' : '触发分析' }}
            </v-btn>
          </div>

          <div class="ask-section">
            <div class="section-title">追问 Agent</div>
            <v-text-field
              v-model="askQuestion"
              density="compact"
              placeholder="如：用户修改了哪些配置？"
              hide-details
              variant="outlined"
              @keyup.enter="submitAsk"
            />
            <v-btn
              size="small"
              color="primary"
              :loading="askLoading"
              @click="submitAsk"
              block
            >
              提问
            </v-btn>
            <div v-if="askAnswer" class="ask-answer">
              <v-icon size="small" color="blue">mdi-robot</v-icon>
              <span>{{ askAnswer }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.terminal-replay {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.replay-loading,
.replay-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  gap: 16px;
}

.replay-layout {
  display: flex;
  height: 100%;
  gap: 0;
}

.replay-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.terminal-container {
  flex: 1;
  background: #1e1e1e;
  padding: 8px;
  overflow: hidden;
}

.playback-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: #252526;
  border-top: 1px solid #3c3c3c;
}

.time-display {
  font-family: monospace;
  font-size: 12px;
  color: #ccc;
  white-space: nowrap;
  min-width: 100px;
}

.progress-slider {
  flex: 1;
}

.speed-label {
  color: #ccc;
  font-size: 12px;
}

.replay-sidebar {
  width: 380px;
  min-width: 380px;
  display: flex;
  flex-direction: column;
  border-left: 1px solid #3c3c3c;
  background: #1e1e1e;
  overflow: hidden;
}

.command-timeline {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid #3c3c3c;
}

.sidebar-header h3 {
  font-size: 14px;
  margin: 0;
  color: #e0e0e0;
}

.timeline-filters {
  display: flex;
  gap: 8px;
  padding: 8px 12px;
}

.command-list {
  flex: 1;
  overflow-y: auto;
  padding: 4px 8px;
}

.command-item {
  padding: 8px 10px;
  margin-bottom: 4px;
  border-radius: 4px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}

.command-item:hover {
  background: #2a2d2e;
}

.command-item.active {
  background: #2d4f5e;
  border-color: #3a7ca5;
}

.command-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.command-time {
  font-family: monospace;
  font-size: 11px;
  color: #888;
}

.command-seq {
  font-size: 11px;
  color: #666;
}

.command-text {
  font-family: 'Menlo', 'Monaco', monospace;
  font-size: 12px;
  color: #d4d4d4;
  white-space: pre-wrap;
  word-break: break-all;
}

.command-categories {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.empty-commands {
  padding: 20px;
  text-align: center;
  color: #666;
  font-size: 13px;
}

.ai-audit-panel {
  height: 45%;
  min-height: 200px;
  display: flex;
  flex-direction: column;
  border-top: 1px solid #3c3c3c;
  overflow: hidden;
}

.analysis-content {
  flex: 1;
  overflow-y: auto;
  padding: 8px 12px;
}

.analysis-section {
  margin-bottom: 12px;
}

.section-title {
  font-size: 12px;
  font-weight: bold;
  color: #aaa;
  margin-bottom: 6px;
  text-transform: uppercase;
}

.analysis-summary {
  font-size: 13px;
  color: #d4d4d4;
  margin: 0 0 6px 0;
  line-height: 1.5;
}

.analysis-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: #888;
}

.event-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  font-size: 12px;
  color: #ccc;
  cursor: pointer;
  border-radius: 4px;
}

.event-item:hover {
  background: #2a2d2e;
}

.event-time {
  font-family: monospace;
  color: #888;
  font-size: 11px;
  min-width: 50px;
}

.event-type {
  color: #6db4d6;
  font-size: 11px;
}

.event-desc {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.event-seq {
  color: #666;
  font-size: 11px;
}

.risk-item {
  padding: 8px;
  margin-bottom: 6px;
  border: 1px solid #444;
  border-radius: 4px;
  cursor: pointer;
}

.risk-item:hover {
  background: #2a2d2e;
}

.risk-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.risk-type {
  font-size: 11px;
  color: #6db4d6;
}

.risk-seq {
  margin-left: auto;
  font-size: 11px;
  color: #666;
}

.risk-desc {
  font-size: 12px;
  color: #d4d4d4;
  margin-bottom: 2px;
}

.risk-impact,
.risk-recommendation {
  font-size: 11px;
  color: #999;
}

.analysis-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 20px;
  color: #888;
  font-size: 13px;
  text-align: center;
}

.ask-section {
  padding: 8px 12px;
  border-top: 1px solid #3c3c3c;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ask-answer {
  padding: 8px;
  background: #2a2d2e;
  border-radius: 4px;
  font-size: 12px;
  color: #d4d4d4;
  display: flex;
  gap: 6px;
  align-items: flex-start;
  max-height: 150px;
  overflow-y: auto;
}
</style>
