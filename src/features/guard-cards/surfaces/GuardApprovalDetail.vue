<template>
  <div class="gc-approval-detail" data-test="guard-approval-detail">
    <GuardCardShell
      :kind-id="request.kind_id"
      :kind-label="resolvedKindLabel"
      :summary="request.summary"
      :risk="request.risk"
      :preview="request.preview ?? null"
      :plugin-card-ui="request.plugin_card_ui ?? null"
      density="detail"
      :show-actions="false"
      borderless
    >
      <template v-if="!hasPreviewBlocks && !hasPluginCardUi" #empty>
        <GuardResourcePanel
          :payload="request.payload || {}"
          data-test="approval-detail-fallback"
        />
      </template>
    </GuardCardShell>

    <section
      v-if="(showStages && request.stages.length) || showProgress"
      class="gc-approval-timeline mt-2"
      data-test="approval-stages-timeline"
    >
      <h4 v-if="showStages && request.stages.length" class="gc-approval-timeline__heading">
        {{ t('guard.detail.stagesTitle') }}
      </h4>

      <GuardProgress
        v-if="showProgress"
        :status="request.status"
        :current-stage="request.current_stage"
        :stage-count="request.stages.length"
      />

      <ol v-if="showStages && request.stages.length" class="gc-approval-timeline__list">
        <li
          v-for="stage in request.stages"
          :key="stage.index"
          class="gc-approval-timeline__item"
          :class="[`is-${stage.status}`]"
          data-test="approval-stage"
        >
          <span class="gc-approval-timeline__marker" aria-hidden="true">{{ stage.index + 1 }}</span>
          <div class="gc-approval-timeline__content">
            <div class="gc-approval-timeline__row">
              <span class="gc-approval-timeline__title">{{ t('guard.detail.stage', { index: stage.index + 1 }) }}</span>
              <v-chip size="x-small" :color="stageStatusColor(stage.status)" variant="tonal">
                {{ t(`guard.stageStatus.${stage.status}`) }}
              </v-chip>
              <span v-if="stage.status !== 'passed'" class="gc-approval-timeline__quota">
                {{ t('guard.detail.votesProgress', { approved: approvedCount(stage), required: stage.required }) }}
              </span>
            </div>

            <div v-if="stage.status !== 'passed'" class="gc-approval-timeline__candidates">
              {{ t('guard.detail.candidates', { count: stage.candidates.length }) }}
            </div>

            <ul v-if="stage.votes.length" class="gc-approval-timeline__votes">
              <li
                v-for="voteItem in stage.votes"
                :key="`${stage.index}-${voteItem.user_id}-${voteItem.created_at}`"
                class="gc-approval-timeline__vote"
                data-test="approval-stage-vote"
              >
                <span class="gc-approval-timeline__vote-user">
                  {{ voteItem.user_name || t('guard.detail.user', { id: voteItem.user_id }) }}
                </span>
                <span
                  v-if="!(stage.status === 'passed' && voteItem.decision === 'approve')"
                  class="gc-approval-timeline__vote-decision"
                  :class="`is-${voteItem.decision}`"
                >
                  {{ t(`guard.decision.${voteItem.decision}`) }}
                </span>
                <span class="gc-approval-timeline__vote-time">{{ formatTime(voteItem.created_at) }}</span>
              </li>
            </ul>
          </div>
        </li>
      </ol>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GuardRequestItem, GuardStageItem } from '@/shared/api/guard'
import GuardProgress from '@/views/guard/components/GuardProgress.vue'
import GuardResourcePanel from '@/views/guard/components/GuardResourcePanel.vue'
import GuardCardShell from '../core/GuardCardShell.vue'
import { resolveGuardKindLabel } from '../core/kindLabel'

const props = withDefaults(defineProps<{
  request: GuardRequestItem
  kindLabel?: string
  showProgress?: boolean
  showStages?: boolean
}>(), {
  kindLabel: '',
  showProgress: true,
  showStages: true,
})

const { t, locale, te, tm, rt } = useI18n()

const hasPreviewBlocks = computed(() => Boolean(props.request.preview?.blocks?.length))
const hasPluginCardUi = computed(() =>
  Boolean(props.request.plugin_card_ui?.plugin_id && props.request.plugin_card_ui?.kind_id),
)

const resolvedKindLabel = computed(() => {
  if (props.kindLabel) return props.kindLabel
  return resolveGuardKindLabel(props.request.kind_id, props.request.kind_labels, { t, locale, te, tm, rt })
})

function approvedCount(stage: GuardStageItem): number {
  return stage.votes.filter((vote) => vote.decision === 'approve').length
}

function stageStatusColor(status: string): string {
  if (status === 'passed') return 'success'
  if (status === 'rejected') return 'error'
  if (status === 'active') return 'primary'
  return 'grey'
}

function formatTime(value: string | null): string {
  if (!value) return '-'
  return new Date(value).toLocaleString()
}
</script>

<style scoped>
.gc-approval-detail {
  display: grid;
  gap: 12px;
}

.gc-approval-detail__status-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.gc-approval-timeline {
  display: grid;
  gap: 10px;
}

.gc-approval-timeline__heading {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  opacity: 0.8;
}

.gc-approval-timeline__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.gc-approval-timeline__item {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 10px;
  align-items: start;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(var(--v-border-color, 24 24 27), 0.12);
  background: rgba(var(--v-theme-surface-variant, 244 245 247), 0.25);
}

.gc-approval-timeline__item.is-active {
  border-color: rgba(var(--v-theme-primary, 24 103 192), 0.4);
  background: rgba(var(--v-theme-primary, 24 103 192), 0.05);
}

.gc-approval-timeline__marker {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  background: rgba(var(--v-theme-on-surface, 24 24 27), 0.1);
}

.gc-approval-timeline__item.is-passed .gc-approval-timeline__marker {
  color: #16a34a;
  background: rgba(22, 163, 74, 0.14);
}

.gc-approval-timeline__item.is-rejected .gc-approval-timeline__marker {
  color: #dc2626;
  background: rgba(220, 38, 38, 0.14);
}

.gc-approval-timeline__item.is-active .gc-approval-timeline__marker {
  color: rgb(var(--v-theme-primary, 24 103 192));
  background: rgba(var(--v-theme-primary, 24 103 192), 0.14);
}

.gc-approval-timeline__content {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.gc-approval-timeline__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.gc-approval-timeline__title {
  font-size: 13px;
  font-weight: 700;
}

.gc-approval-timeline__quota,
.gc-approval-timeline__candidates {
  font-size: 12px;
  opacity: 0.72;
}

.gc-approval-timeline__votes {
  list-style: none;
  margin: 4px 0 0;
  padding: 0;
  display: grid;
  gap: 4px;
}

.gc-approval-timeline__vote {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.gc-approval-timeline__vote-user {
  font-weight: 600;
}

.gc-approval-timeline__vote-decision.is-approve {
  color: #16a34a;
  font-weight: 600;
}

.gc-approval-timeline__vote-decision.is-reject {
  color: #dc2626;
  font-weight: 600;
}

.gc-approval-timeline__vote-decision.is-changes {
  color: #d97706;
  font-weight: 600;
}

.gc-approval-timeline__vote-time,
.gc-approval-timeline__vote-note {
  opacity: 0.75;
}
</style>
