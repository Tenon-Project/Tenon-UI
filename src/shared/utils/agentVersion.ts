/**
 * 规范化节点客户端版本号展示文本。
 *
 * 后端在节点尚未上报版本或旧客户端场景可能返回空串或 `unknown`，
 * 此类占位值不应渲染为 `vunknown`；若原始值已带 `v` / `V` 前缀则保留单一 `v` 前缀。
 */
export function formatAgentVersion(raw: unknown): string {
  const normalized = stripAgentVersionPrefix(raw)
  return normalized ? `v${normalized}` : ''
}

/**
 * 提取不含前缀 `v` 的干净版本号；空值或 `unknown` 返回空串。
 *
 * 适用于文案模板自身已带 `v{version}` 前缀的场景（如 `可升级至 v{version}`）。
 */
export function stripAgentVersionPrefix(raw: unknown): string {
  if (raw === null || raw === undefined) return ''
  const trimmed = String(raw).trim()
  if (!trimmed) return ''
  const stripped = trimmed.replace(/^v+/i, '').trim()
  if (!stripped || stripped.toLowerCase() === 'unknown' || stripped === '--') {
    return ''
  }
  return stripped
}
