<template>
  <div class="gc-block-list" data-test="block-renderer">
    <template v-for="(block, index) in blocks" :key="`${block.type}-${index}`">
      <component
        :is="resolveBlockComponent(block.type)"
        v-if="resolveBlockComponent(block.type)"
        :block="block"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import type { GuardPreviewBlock } from '@/shared/api/guard'
import TargetsBlock from './TargetsBlock.vue'
import CodeBlock from './CodeBlock.vue'
import FilesBlock from './FilesBlock.vue'
import PlanBlock from './PlanBlock.vue'
import DiffBlock from './DiffBlock.vue'
import ImpactBlock from './ImpactBlock.vue'
import KvBlock from './KvBlock.vue'
import ToolArgsBlock from './ToolArgsBlock.vue'
import LegacyBlock from './LegacyBlock.vue'

defineProps<{
  blocks: GuardPreviewBlock[]
}>()

const BLOCK_COMPONENT_MAP: Record<GuardPreviewBlock['type'], Component> = {
  targets: TargetsBlock,
  code: CodeBlock,
  files: FilesBlock,
  plan: PlanBlock,
  diff: DiffBlock,
  impact: ImpactBlock,
  key_values: KvBlock,
  tool_args: ToolArgsBlock,
  summary: LegacyBlock,
  resources: LegacyBlock,
  dry_run: LegacyBlock,
  risk: LegacyBlock,
  link: LegacyBlock,
}

function resolveBlockComponent(type: GuardPreviewBlock['type']): Component | undefined {
  return BLOCK_COMPONENT_MAP[type]
}
</script>

<style scoped>
.gc-block-list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.gc-block-list > * {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}
</style>
