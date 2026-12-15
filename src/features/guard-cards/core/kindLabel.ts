export interface KindLabelTranslator {
  t: (key: string) => string
  locale?: { value: string } | string
  te?: (key: string) => boolean
  tm?: (key: string) => unknown
  rt?: (message: never) => string
}

/**
 * 解析受控操作类型的本地化名称。
 *
 * `guard.kindLabels` 键名包含点号（如 `cluster.command.execute`），直接调用 `t('guard.kindLabels.cluster.command.execute')`
 * 在 vue-i18n 中会按嵌套路径查找并触发告警，因此优先通过 `tm('guard.kindLabels')` 按扁平键读取。
 */
export function resolveGuardKindLabel(
  kindId: string,
  labels: Record<string, string> | undefined,
  i18n: KindLabelTranslator,
): string {
  if (labels && Object.keys(labels).length > 0) {
    const active = typeof i18n.locale === 'string'
      ? i18n.locale
      : String(i18n.locale?.value ?? 'zh-CN')
    return labels[active] || labels['zh-CN'] || labels.en || kindId
  }
  if (!kindId) return ''
  const key = `guard.kindLabels.${kindId}`
  if (typeof i18n.te === 'function' && i18n.te(key)) {
    return i18n.t(key)
  }
  if (typeof i18n.tm === 'function') {
    const map = i18n.tm('guard.kindLabels') as Record<string, unknown> | undefined
    const entry = map?.[kindId]
    if (typeof entry === 'string') return entry
    if (entry && typeof i18n.rt === 'function') return i18n.rt(entry as never)
  }
  const translated = i18n.t(key)
  return translated === key ? kindId : translated
}
