/**
 * 宿主工具卡注册表。
 *
 * 后端 `GET /api/agent/tool-cards` 只下发「工具名 / 动作 → 卡片标识」的元数据，
 * 卡片文件本身是**编译期资源**，由这里的 `import.meta.glob` 决定：
 *
 * - 后端不能指定任意文件路径（那等于允许后端把任意文件当组件加载）
 * - 卡片在 `vue-tsc` 与构建期就被检查，不再是运行时编译的黑盒
 *
 * 插件时代的 `vue3-sfc-loader` 方案已经移除。
 */

/** 卡片标识 → 惰性组件加载器。 */
const loaders = import.meta.glob('./toolCards/*ToolCard.vue') as Record<
  string,
  () => Promise<{ default: unknown }>
>

/**
 * 把后端下发的卡片标识解析成组件加载器。
 *
 * @param cardKey 后端注册表里的 `card_key`，例如 `NodeStatusToolCard`。
 * @returns 组件加载器；未注册的标识返回 `undefined`（调用方退化为通用卡）。
 */
export function resolveToolCardLoader(
  cardKey: string,
): (() => Promise<{ default: unknown }>) | undefined {
  const key = String(cardKey || '').trim()
  if (!key) return undefined
  return loaders[`./toolCards/${key}.vue`]
}

/**
 * 列出所有已编译进宿主的卡片标识，供测试与调试核对覆盖度。
 *
 * @returns 卡片标识列表（不含 `.vue` 后缀）。
 */
export function listBundledToolCardKeys(): string[] {
  return Object.keys(loaders)
    .map((path) => path.replace(/^\.\/toolCards\//, '').replace(/\.vue$/, ''))
    .sort()
}