import type { GuardPreviewHeadline } from '@/shared/api/guard'
import type { TranslateFn } from './types'

export interface GuardTitleOptions {
  /** 当 `title` 模板同时包含 `{target}` 与 `{count}` 时，缺失 `count` 会优雅回退到 `titleTarget`。 */
  withCount?: boolean
  /** 仅提供 `count` 而缺失 `object_label` 时是否回退到 `titleCount`。 */
  hasTitleCount?: boolean
}

/** 根据 preview headline、i18n 模板与摘要回退构建健壮的场景化标题。 */
export function resolveGuardCardTitle(
  keyPrefix: string,
  headline: GuardPreviewHeadline | null | undefined,
  t: TranslateFn,
  fallbackSummary?: string,
  options: GuardTitleOptions = {},
): string {
  const { withCount = false, hasTitleCount = true } = options
  const count = headline?.count
  const hasCount = typeof count === 'number' && count > 0
  if (headline?.object_label) {
    if (withCount && !hasCount) {
      return t(`${keyPrefix}.titleTarget`, { target: headline.object_label })
    }
    return t(`${keyPrefix}.title`, {
      target: headline.object_label,
      count: hasCount ? count : 0,
    })
  }
  if (hasTitleCount && hasCount) {
    return t(`${keyPrefix}.titleCount`, { count })
  }
  if (fallbackSummary) return fallbackSummary
  return t(`${keyPrefix}.titleFallback`)
}
