import type { Component } from 'vue'
import type { GuardPreviewBlock, GuardPreviewHeadline } from '@/shared/api/guard'

export type TranslateFn = (key: string, params?: Record<string, unknown>) => string

export type GuardCardDensity = 'full' | 'detail' | 'inline' | 'compact'

export interface GuardCardStep {
  id: string
  labelKey: string
  blocks: GuardPreviewBlock['type'][]
}

export interface GuardCardDefinition {
  kind: string
  icon: string
  title: (headline: GuardPreviewHeadline | null | undefined, t: TranslateFn, fallbackSummary?: string) => string
  confirmLabelKey: string
  steps: GuardCardStep[]
  component?: Component
}
