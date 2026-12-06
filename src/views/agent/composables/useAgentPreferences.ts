/**
 * Agent 个性化设置的共享状态。
 *
 * 为什么做成模块级单例：同一份偏好被两个互不相干的消费方使用——
 * `App.vue` 的悬浮按钮显隐（应用启动时就要知道）与设置页的个性化
 * 面板（读写表单）。各自独立请求既浪费，又会出现"设置页刚保存、
 * 悬浮按钮还不知道"的窗口期。
 *
 * 加载语义：
 * - `idle` / `loading` 期间悬浮按钮不渲染（避免先闪现再消失）；
 * - `ready` 时按 `show_dock` 渲染；
 * - `error` 时回退为显示——悬浮按钮只是入口而非安全边界，加载失败
 *   不应让老用户永久失去入口；修正机会在下次路由刷新。
 */
import { computed, ref } from 'vue'
import { agentApiPath } from '@/shared/api/paths'
import {
  getAgentUserPreferences,
  saveAgentUserPreferences,
  type AgentUserPreferences,
} from '@/views/agent/services/agentConfigApi'

/** 共享状态的加载阶段。 */
export type AgentPreferencesState = 'idle' | 'loading' | 'ready' | 'error'

/** 与后端模型默认行一致的初始值；仅作为未加载期间的占位。 */
export const DEFAULT_AGENT_PREFERENCES: AgentUserPreferences = {
  base_style: 'default',
  warmth: 'default',
  enthusiasm: 'default',
  emoji_usage: 'default',
  visual_answers: 'default',
  headers_lists: 'default',
  custom_instructions: '',
  show_dock: true,
}

const state = ref<AgentPreferencesState>('idle')
const preferences = ref<AgentUserPreferences>({ ...DEFAULT_AGENT_PREFERENCES })
// 并发 load 以最后一次发起为准：迟到的旧响应不覆盖新状态。
let generation = 0

/**
 * 取个性化设置的共享 store。
 *
 * @returns 状态、偏好、悬浮按钮可见性与读写方法。
 */
export function useAgentPreferences() {
  /**
   * 读取本人偏好并写入共享状态。
   *
   * 失败时状态置 `error` 并向上抛出，由调用方决定是否提示；
   * 共享偏好保持上一个已知值（或默认值）。
   */
  async function load(): Promise<void> {
    const current = ++generation
    state.value = 'loading'
    try {
      const data = await getAgentUserPreferences(agentApiPath())
      if (current !== generation) return
      preferences.value = { ...DEFAULT_AGENT_PREFERENCES, ...data }
      state.value = 'ready'
    } catch (reason) {
      if (current !== generation) return
      state.value = 'error'
      throw reason
    }
  }

  /**
   * 全量保存本人偏好，成功后同步共享状态（悬浮按钮立即响应）。
   *
   * 保存晚于任何在途 load 的发起：成功后推进 generation，让旧 load 的
   * 迟到响应因对不上代际而被丢弃——保存是显式用户意图，最后意图胜出，
   * 否则保存完成前发起、完成后才返回的旧 GET 会把刚保存的值冲掉。
   *
   * @param next 完整偏好载荷（PUT 语义，所有字段必填）。
   * @returns 保存后的完整偏好载荷。
   */
  async function save(next: AgentUserPreferences): Promise<AgentUserPreferences> {
    const saved = await saveAgentUserPreferences(agentApiPath(), next)
    generation += 1
    preferences.value = { ...DEFAULT_AGENT_PREFERENCES, ...saved }
    state.value = 'ready'
    return saved
  }

  /** 悬浮按钮可见性：确认偏好前不渲染，加载失败回退显示。 */
  const dockVisible = computed(
    () => state.value === 'error' || (state.value === 'ready' && preferences.value.show_dock),
  )

  return { state, preferences, dockVisible, load, save }
}
