type ToolCardData = Record<string, any>

export interface ToolCardActionPayload {
  type: string
  label?: string
  tool: ToolCardData
  data?: Record<string, unknown>
}

/** 统一构造 Agent 工具卡片交互事件，交给 agent-core 工作区执行真实动作。 */
export function toolCardAction(
  tool: ToolCardData,
  type: string,
  label?: string,
  data: Record<string, unknown> = {},
): ToolCardActionPayload {
  return {
    type,
    label,
    tool,
    data,
  }
}
