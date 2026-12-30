<template>
  <section class="sm-page package-proxy-page">
    <header class="sm-page__header">
      <div class="sm-page__title">
        <div class="sm-page__icon">
          <v-icon icon="mdi-package-variant-closed" size="26" />
        </div>
        <div class="sm-page__copy">
          <h1 class="sm-page__heading">{{ $t('packageProxy.title') }}</h1>
          <p class="pp-page__subtitle">{{ $t('packageProxy.subtitle') }}</p>
        </div>
      </div>
      <div class="sm-page__actions">
        <v-btn
          variant="tonal"
          prepend-icon="mdi-refresh"
          :loading="loading"
          @click="loadPage"
        >
          {{ $t('common.actions.refresh') }}
        </v-btn>
        <v-btn
          v-if="canConfigure"
          color="primary"
          variant="flat"
          prepend-icon="mdi-plus"
          @click="openGroupDialog()"
        >
          {{ $t('packageProxy.groups.create') }}
        </v-btn>
      </div>
    </header>

    <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact">
      {{ errorMessage }}
    </v-alert>

    <div v-if="loading" class="pp-skeleton-stack" aria-live="polite">
      <div class="sm-panel pp-panel">
        <div class="pp-kpi-grid">
          <v-skeleton-loader v-for="n in 4" :key="n" type="list-item-two-line" />
        </div>
      </div>
      <div class="sm-panel pp-panel">
        <v-skeleton-loader type="heading, article" />
      </div>
    </div>

    <template v-else>
      <!-- 存储与用量概览 -->
      <section class="sm-panel pp-overview-panel" aria-live="polite">
        <div class="pp-kpi-grid">
          <div class="pp-kpi-tile">
            <div class="pp-kpi-tile__icon pp-kpi-tile__icon--primary">
              <v-icon icon="mdi-database-outline" size="20" />
            </div>
            <div class="pp-kpi-tile__body">
              <span class="pp-kpi-tile__label">{{ $t('packageProxy.usage.usedBytes') }}</span>
              <strong class="pp-kpi-tile__value">{{ formatBytes(usage?.used_bytes ?? 0) }}</strong>
            </div>
          </div>

          <div class="pp-kpi-tile">
            <div class="pp-kpi-tile__icon pp-kpi-tile__icon--info">
              <v-icon icon="mdi-arrow-expand-all" size="20" />
            </div>
            <div class="pp-kpi-tile__body">
              <span class="pp-kpi-tile__label">{{ $t('packageProxy.usage.maxBytes') }}</span>
              <strong class="pp-kpi-tile__value">
                {{ usage?.max_cache_bytes ? formatBytes(usage.max_cache_bytes) : $t('packageProxy.usage.unlimited') }}
              </strong>
            </div>
          </div>

          <div class="pp-kpi-tile">
            <div class="pp-kpi-tile__icon pp-kpi-tile__icon--success">
              <v-icon icon="mdi-file-check-outline" size="20" />
            </div>
            <div class="pp-kpi-tile__body">
              <span class="pp-kpi-tile__label">{{ $t('packageProxy.usage.readyFiles') }}</span>
              <strong class="pp-kpi-tile__value">{{ usage?.ready_files ?? 0 }}</strong>
            </div>
          </div>

          <div class="pp-kpi-tile">
            <div class="pp-kpi-tile__icon pp-kpi-tile__icon--warning">
              <v-icon icon="mdi-lock-outline" size="20" />
            </div>
            <div class="pp-kpi-tile__body">
              <span class="pp-kpi-tile__label">{{ $t('packageProxy.usage.lockedFiles') }}</span>
              <strong class="pp-kpi-tile__value">{{ usage?.locked_files ?? 0 }}</strong>
            </div>
          </div>
        </div>

        <div class="pp-storage-bar">
          <div class="pp-storage-bar__meter">
            <div class="pp-storage-bar__meta">
              <span class="pp-storage-bar__title">{{ $t('packageProxy.usage.capacityLabel') }}</span>
              <span class="pp-storage-bar__ratio">
                <template v-if="usage?.max_cache_bytes">
                  {{ formatBytes(usage.used_bytes) }} / {{ formatBytes(usage.max_cache_bytes) }} ({{ usagePercent }}%)
                </template>
                <template v-else>
                  {{ formatBytes(usage?.used_bytes ?? 0) }} · {{ $t('packageProxy.usage.unlimited') }}
                </template>
              </span>
            </div>
            <v-progress-linear
              :model-value="usage?.max_cache_bytes ? usagePercent : 0"
              :color="usageBarColor"
              bg-color="on-surface"
              bg-opacity="0.1"
              height="6"
              rounded="pill"
            />
          </div>

          <div class="pp-storage-bar__actions">
            <v-chip
              size="small"
              variant="tonal"
              :color="usage?.lru_eviction_enabled !== false ? 'success' : 'default'"
              :prepend-icon="usage?.lru_eviction_enabled !== false ? 'mdi-auto-fix' : 'mdi-pause-circle-outline'"
            >
              {{
                usage?.lru_eviction_enabled !== false
                  ? $t('packageProxy.usage.autoCleanOn')
                  : $t('packageProxy.usage.autoCleanOff')
              }}
            </v-chip>

            <v-btn
              v-if="canRead && canCleanup"
              color="warning"
              variant="tonal"
              size="small"
              prepend-icon="mdi-broom"
              :loading="cleanupRunning || !!cleanupTicket"
              @click="cleanupDialog = true"
            >
              {{ $t('packageProxy.cleanup.trigger') }}
            </v-btn>
          </div>
        </div>
      </section>

      <!-- 权限不足态 -->
      <v-alert
        v-if="!canRead"
        type="info"
        variant="tonal"
      >
        {{ $t('common.feedback.permissionDenied') }}
      </v-alert>

      <template v-else>
        <!-- 源组配置 -->
        <section class="sm-panel pp-panel">
          <header class="pp-section-header">
            <div class="pp-section-header__left">
              <v-icon icon="mdi-source-repository-multiple" size="20" class="pp-section-header__icon" />
              <h2 class="pp-section-title">{{ $t('packageProxy.groups.title') }}</h2>
              <v-chip size="x-small" variant="tonal" class="pp-count-chip">
                {{ groups.length }}
              </v-chip>
            </div>
          </header>

          <div v-if="groups.length === 0" class="pp-empty">
            <StateIllustration name="no-python-packages" :width="144" />
            <p class="pp-empty__text">{{ $t('packageProxy.groups.empty') }}</p>
            <v-btn
              v-if="canConfigure"
              color="primary"
              variant="tonal"
              size="small"
              prepend-icon="mdi-plus"
              @click="openGroupDialog()"
            >
              {{ $t('packageProxy.groups.create') }}
            </v-btn>
          </div>

          <div v-else class="pp-groups-grid">
            <article v-for="group in groups" :key="group.group_id" class="pp-group-card">
              <header class="pp-group-card__header">
                <div class="pp-group-card__heading">
                  <div class="pp-group-card__title-row">
                    <h3 class="pp-group-card__name" :title="group.name">{{ group.name }}</h3>
                    <v-chip v-if="group.is_default" size="x-small" color="primary" variant="tonal">
                      {{ $t('packageProxy.groups.defaultChip') }}
                    </v-chip>
                  </div>
                  <code class="pp-group-card__id" :title="group.group_id">{{ group.group_id }}</code>
                </div>
                <v-chip
                  size="x-small"
                  variant="tonal"
                  :color="group.enabled ? 'success' : 'default'"
                >
                  {{ group.enabled ? $t('packageProxy.groups.enabledChip') : $t('packageProxy.groups.disabledChip') }}
                </v-chip>
              </header>

              <dl class="pp-group-card__meta">
                <div v-for="entry in groupAddresses(group)" :key="entry.label" class="pp-group-address">
                  <dt>{{ entry.label }}</dt>
                  <dd>
                    <span v-if="!entry.values.length">—</span>
                    <code v-for="address in entry.values.slice(0, 3)" :key="address">{{ address }}</code>
                    <details v-if="entry.values.length > 3">
                      <summary>{{ t('packageProxy.groups.moreAddresses', { count: entry.values.length - 3 }) }}</summary>
                      <code v-for="address in entry.values.slice(3)" :key="address">{{ address }}</code>
                    </details>
                  </dd>
                </div>
              </dl>

              <footer class="pp-group-card__footer">
                <v-btn
                  size="small"
                  variant="tonal"
                  color="primary"
                  prepend-icon="mdi-eye-outline"
                  @click="openGroupDetail(group.group_id)"
                >
                  {{ $t('common.actions.detail') }}
                </v-btn>
                <v-btn
                  v-if="canConfigure"
                  size="small"
                  variant="text"
                  prepend-icon="mdi-pencil-outline"
                  @click="openGroupDialog(group)"
                >
                  {{ $t('common.actions.edit') }}
                </v-btn>
                <v-menu v-if="canConfigure">
                  <template #activator="{ props }">
                    <v-btn
                      size="small"
                      variant="text"
                      class="pp-group-card__more"
                      v-bind="props"
                      icon="mdi-dots-vertical"
                    />
                  </template>
                  <v-list density="compact">
                    <v-list-item
                      prepend-icon="mdi-delete-outline"
                      base-color="error"
                      @click="confirmDeleteGroup(group)"
                    >
                      <v-list-item-title>{{ $t('common.actions.delete') }}</v-list-item-title>
                    </v-list-item>
                  </v-list>
                </v-menu>
              </footer>
            </article>
          </div>
        </section>

        <!-- 缓存文件与策略 -->
        <section class="sm-panel pp-panel">
          <button
            type="button"
            class="pp-cache-toggle"
            :aria-expanded="cacheOpen"
            @click="toggleCachePanel"
          >
            <div class="pp-section-header__left">
              <v-icon icon="mdi-folder-zip-outline" size="20" class="pp-section-header__icon" />
              <span class="pp-section-title">{{ t('packageProxy.cache') }}</span>
              <v-chip size="x-small" variant="tonal" class="pp-count-chip">
                {{ usage?.ready_files ?? 0 }}
              </v-chip>
            </div>
            <div class="pp-cache-toggle__right">
              <span class="pp-cache-toggle__hint">
                {{ cacheOpen ? $t('packageProxy.cacheSection.collapseHint') : $t('packageProxy.cacheSection.expandHint') }}
              </span>
              <v-icon
                icon="mdi-chevron-down"
                size="20"
                class="pp-cache-toggle__chevron"
                :class="{ 'pp-cache-toggle__chevron--open': cacheOpen }"
              />
            </div>
          </button>

          <div v-if="cacheOpen" class="pp-cache-body">
            <v-form
              v-if="canConfigure"
              class="pp-policy-bar"
              @submit.prevent="savePolicy"
            >
              <div class="pp-policy-bar__label">
                <v-icon icon="mdi-tune-variant" size="18" />
                <span>{{ $t('packageProxy.cacheSection.policyTitle') }}</span>
              </div>
              <v-text-field
                v-model.number="capacity"
                type="number"
                min="0"
                step="any"
                density="compact"
                variant="outlined"
                :label="t('packageProxy.capacity')"
                hide-details
                class="pp-policy-bar__input"
              />
              <v-switch
                v-model="autoClean"
                color="primary"
                density="compact"
                :label="t('packageProxy.autoClean')"
                hide-details
                class="pp-policy-bar__switch"
              />
              <v-btn
                type="submit"
                color="primary"
                variant="tonal"
                size="small"
                class="pp-policy-bar__submit"
                :loading="saving"
              >
                {{ t('common.actions.save') }}
              </v-btn>
            </v-form>

            <div class="pp-cache-search">
              <v-text-field
                v-model="query"
                density="compact"
                variant="outlined"
                clearable
                hide-details
                :label="t('packageProxy.search')"
                prepend-inner-icon="mdi-magnify"
                @click:clear="handleClearQuery"
                @keyup.enter="searchFiles"
              />
              <v-btn
                variant="tonal"
                size="small"
                prepend-icon="mdi-magnify"
                :loading="filesLoading"
                @click="searchFiles"
              >
                {{ $t('packageProxy.search') }}
              </v-btn>
            </div>

            <v-progress-linear v-if="filesLoading" indeterminate color="primary" height="2" class="mb-3" />

            <div v-if="!filesLoading && files.length === 0" class="pp-empty pp-empty--compact">
              <StateIllustration name="no-files" :width="104" />
              <p class="pp-empty__text">{{ $t('packageProxy.cacheSection.empty') }}</p>
            </div>

            <div v-else-if="files.length > 0" class="pp-file-list">
              <div v-for="file in files" :key="file.id" class="pp-file-row">
                <div class="pp-file-row__main">
                  <v-icon icon="mdi-package-variant" size="18" class="pp-file-row__icon" />
                  <code class="pp-file-row__name" :title="file.filename">{{ file.filename }}</code>
                </div>
                <div class="pp-file-row__meta">
                  <v-chip v-if="file.locked_by_plugins?.length" size="x-small" color="info"
                    variant="tonal" prepend-icon="mdi-lock" class="pp-plugin-lock" :title="file.locked_by_plugins.join(', ')">
                    {{ t('packageProxy.cacheSection.pluginLock', { name: file.locked_by_plugins.join(', ') }) }}
                  </v-chip>
                  <v-chip v-if="file.locked" size="x-small" color="warning" variant="tonal" prepend-icon="mdi-lock">
                    {{ $t('packageProxy.cacheSection.lockedChip') }}
                  </v-chip>
                  <span class="pp-file-row__size">{{ formatBytes(file.size) }}</span>
                  <v-btn
                    v-if="canLock"
                    :icon="file.locked || file.locked_by_plugins?.length ? 'mdi-lock' : 'mdi-lock-open-outline'"
                    :color="file.locked ? 'warning' : undefined"
                    :aria-label="file.locked_by_plugins?.length
                      ? t('packageProxy.cacheSection.pluginLock', { name: file.locked_by_plugins.join(', ') })
                      : t(file.locked ? 'packageProxy.unlock' : 'packageProxy.lock')"
                    size="small"
                    variant="text"
                    :disabled="saving || !!file.locked_by_plugins?.length"
                    @click="toggleLock(file)"
                  />
                </div>
              </div>
            </div>

            <div class="pp-pagination">
              <v-btn
                icon="mdi-chevron-left"
                variant="tonal"
                size="x-small"
                :disabled="filePage <= 1 || filesLoading"
                @click="loadFiles(filePage - 1)"
              />
              <span class="pp-pagination__label">{{ $t('packageProxy.cacheSection.page', { page: filePage }) }}</span>
              <v-btn
                icon="mdi-chevron-right"
                variant="tonal"
                size="x-small"
                :disabled="!fileHasMore || filesLoading"
                @click="loadFiles(filePage + 1)"
              />
            </div>
          </div>
        </section>

        <!-- 预热任务 -->
        <section class="sm-panel pp-panel">
          <header class="pp-section-header">
            <div class="pp-section-header__left">
              <v-icon icon="mdi-fire" size="20" class="pp-section-header__icon" />
              <h2 class="pp-section-title">{{ $t('packageProxy.preheats.title') }}</h2>
              <v-chip size="x-small" variant="tonal" class="pp-count-chip">
                {{ preheats.length }}
              </v-chip>
            </div>
            <v-btn
              v-if="canPreheat"
              color="primary"
              variant="tonal"
              size="small"
              prepend-icon="mdi-fire"
              @click="openPreheat"
            >
              {{ $t('packageProxy.preheats.create') }}
            </v-btn>
          </header>

          <div v-if="preheats.length === 0" class="pp-empty">
            <StateIllustration name="no-scheduled-jobs" :width="144" />
            <p class="pp-empty__text">{{ $t('packageProxy.preheats.empty') }}</p>
          </div>

          <div v-else class="pp-table-wrap">
            <v-data-table-server
              :headers="preheatHeaders"
              :items="preheats"
              :items-length="preheats.length"
              :loading="loading"
              hide-default-footer
              density="comfortable"
              class="pp-preheat-table elevation-0"
            >
              <template #item.requirements="{ item }">
                <div class="pp-preheat-summary">
                  <strong>{{ requirementSummary(item) }}</strong>
                  <small>{{ item.source_group || item.source_hosts?.join(', ') || t('packageProxy.preheats.autoSource') }}</small>
                </div>
              </template>
              <template #item.target="{ item }"><span>{{ targetSummary(item) }}</span></template>
              <template #item.progress="{ item }">
                <div class="pp-preheat-summary">
                  <span v-if="item.progress?.package">{{ item.progress.package }}</span>
                  <span v-else-if="item.progress?.stage && !['cancel_requested', 'cancelled', 'succeeded'].includes(item.status)">{{ stageText(item) }}</span>
                  <span v-else-if="!item.file_total && !item.failure_code">—</span>
                  <small v-if="item.file_total">{{ t('packageProxy.preheats.fileProgress', { ready: item.file_ready || 0, total: item.file_total }) }}</small>
                  <v-progress-linear v-if="!isTerminal(item.status)" :aria-label="stageText(item)" :model-value="progressPercent(item)" :indeterminate="!item.file_total && !item.progress?.total_bytes" color="primary" height="3" />
                  <small v-if="!isTerminal(item.status) && item.progress?.stage === 'fetch_file' && item.progress.total_bytes">{{ formatBytes(transferBytes(item)) }} / {{ formatBytes(item.progress.total_bytes) }}</small>
                  <small v-if="item.failure_code" class="text-error">{{ failureText(item.failure_code) }}</small>
                </div>
              </template>
              <template #item.status="{ item }">
                <v-chip size="small" variant="tonal" :color="preheatStatusColor(item.status)">
                  {{ $t(`packageProxy.preheats.status.${item.status}`) }}
                </v-chip>
              </template>
              <template #item.created_at="{ item }">
                <div class="pp-preheat-summary"><span class="pp-tabular">{{ displayDateTime(item.created_at) }}</span><small>{{ item.requested_by_display || item.requested_by }}</small></div>
              </template>
              <template #item.actions="{ item }">
                <div class="pp-row-actions">
                  <v-btn variant="tonal" size="x-small" @click="showJob(item.job_id)">
                    {{ t('packageProxy.details') }}
                  </v-btn>
                  <v-btn
                    v-if="canPreheat && canRetryPreheat(item)"
                    :disabled="saving"
                    variant="text"
                    size="x-small"
                    color="primary"
                    @click="retry(item.job_id)"
                  >
                    {{ t('packageProxy.retry') }}
                  </v-btn>
                  <v-btn
                    v-if="canPreheat && canCancelPreheat(item)"
                    :disabled="saving"
                    size="x-small"
                    variant="text"
                    color="error"
                    @click="cancelPreheat(item.job_id)"
                  >
                    {{ t('packageProxy.preheats.cancel') }}
                  </v-btn>
                </div>
              </template>
            </v-data-table-server>
          </div>
        </section>
      </template>
    </template>

    <!-- 新建/编辑源组对话框 -->
    <v-dialog v-model="groupDialog" max-width="580">
      <v-card class="pp-dialog-card">
        <v-card-title class="pp-dialog-header">
          <div class="pp-dialog-header__title">
            <v-icon icon="mdi-source-repository" size="20" color="primary" />
            <span>{{ editingGroup ? $t('packageProxy.groups.editTitle') : $t('packageProxy.groups.createTitle') }}</span>
          </div>
          <v-btn icon="mdi-close" variant="text" size="small" @click="groupDialog = false" />
        </v-card-title>
        <v-divider />
        <v-form ref="groupForm" @submit.prevent="submitGroup">
          <v-card-text class="pp-dialog-body">
            <div class="pp-form-grid">
              <v-text-field
                v-model="groupFormModel.group_id"
                density="compact"
                variant="outlined"
                :label="$t('packageProxy.groups.fields.groupId')"
                :readonly="!!editingGroup"
                :rules="[v => !!v || $t('common.validation.required')]"
              />
              <v-text-field
                v-model="groupFormModel.name"
                density="compact"
                variant="outlined"
                :label="$t('packageProxy.groups.fields.name')"
                :rules="[v => !!v || $t('common.validation.required')]"
              />
            </div>
            <v-textarea
              v-model="groupFormModel.urls"
              rows="3"
              density="compact"
              variant="outlined"
              label="index-url"
              :hint="t('packageProxy.groups.indexUrlHint')"
              persistent-hint
              placeholder="https://pypi.org/simple/"
              :rules="[v => !!editingGroup || !!v?.trim() || $t('common.validation.required')]"
            />
            <div class="pp-switch-row">
              <v-switch
                v-model="groupFormModel.enabled"
                :label="$t('packageProxy.groups.fields.enabled')"
                color="primary"
                density="compact"
                hide-details
              />
              <v-switch
                v-model="groupFormModel.is_default"
                :label="$t('packageProxy.groups.fields.isDefault')"
                color="primary"
                density="compact"
                hide-details
              />
            </div>
          </v-card-text>
          <v-divider />
          <v-card-actions class="pp-dialog-actions">
            <v-spacer />
            <v-btn variant="text" @click="groupDialog = false">
              {{ $t('common.actions.close') }}
            </v-btn>
            <v-btn color="primary" variant="flat" type="submit" :loading="saving">
              {{ $t('common.actions.save') }}
            </v-btn>
          </v-card-actions>
        </v-form>
      </v-card>
    </v-dialog>

    <!-- 源组详情 -->
    <v-dialog v-model="detailDialog" max-width="680">
      <v-card class="pp-dialog-card">
        <v-card-title class="pp-dialog-header">
          <div class="pp-dialog-header__title">
            <v-icon icon="mdi-server-network" size="20" color="primary" />
            <span>{{ detail?.name }}</span>
            <code v-if="detail?.group_id" class="pp-group-card__id">{{ detail.group_id }}</code>
          </div>
          <v-btn icon="mdi-close" variant="text" size="small" @click="detailDialog = false" />
        </v-card-title>
        <v-divider />

        <v-tabs v-model="detailTab" color="primary" density="compact" class="px-4">
          <v-tab value="mirrors">{{ $t('packageProxy.detailTabs.mirrors') }}</v-tab>
          <v-tab v-if="canConfigure" value="rules">{{ $t('packageProxy.detailTabs.rules') }}</v-tab>
          <v-tab value="preview">{{ $t('packageProxy.detailTabs.preview') }}</v-tab>
        </v-tabs>
        <v-divider />

        <v-card-text v-if="detail" class="pp-dialog-body">
          <v-window v-model="detailTab">
            <v-window-item value="mirrors">
              <div v-if="detail.mirrors.length === 0" class="pp-empty pp-empty--compact">
                <p class="pp-empty__text">{{ $t('packageProxy.mirrors.empty') }}</p>
              </div>
              <div v-else class="pp-mirror-list">
                <div v-for="mirror in detail.mirrors" :key="mirror.index_url" class="pp-mirror-row">
                  <div class="pp-mirror-row__main">
                    <code class="pp-mirror-row__url">{{ mirror.index_url }}</code>
                    <div class="pp-mirror-row__badges">
                      <v-chip size="x-small" variant="tonal" :color="healthColor(mirror.health_status)">
                        {{ $t(`packageProxy.mirrors.health.${mirror.health_status}`) }}
                      </v-chip>
                      <v-chip
                        v-if="mirror.has_credentials"
                        size="x-small"
                        variant="tonal"
                        color="info"
                        prepend-icon="mdi-key-variant"
                      >
                        {{ $t('packageProxy.mirrors.hasCredentials') }}
                      </v-chip>
                    </div>
                  </div>
                  <v-btn
                    v-if="canConfigure"
                    icon="mdi-key"
                    size="small"
                    variant="tonal"
                    :aria-label="t('packageProxy.rotate')"
                    :title="t('packageProxy.rotate')"
                    @click="rotationUrl = mirror.index_url"
                  />
                </div>
              </div>

              <v-form v-if="canConfigure" class="pp-inline-add mt-4" @submit.prevent="addSource('mirror')">
                <span class="pp-inline-add__label">{{ $t('packageProxy.mirrors.addTitle') }}</span>
                <div class="pp-inline-add__controls">
                  <v-text-field
                    v-model="source.url"
                    density="compact"
                    variant="outlined"
                    hide-details
                    :label="t('packageProxy.mirror')"
                    placeholder="https://pypi.org/simple/"
                  />
                  <v-btn
                    type="submit"
                    color="primary"
                    variant="flat"
                    :disabled="!source.url"
                    :loading="saving"
                  >
                    {{ t('common.actions.save') }}
                  </v-btn>
                </div>
              </v-form>
            </v-window-item>

            <v-window-item v-if="canConfigure" value="rules">
              <div class="pp-detail-stack">
                <v-form class="pp-subcard" @submit.prevent="addSource('rule')">
                  <div class="pp-inline-add__controls">
                    <v-text-field
                      v-model="source.pattern"
                      density="compact"
                      variant="outlined"
                      hide-details
                      :label="t('packageProxy.pattern')"
                      placeholder="torch*"
                    />
                    <v-btn
                      type="submit"
                      color="primary"
                      variant="flat"
                      :disabled="!source.pattern"
                      :loading="saving"
                    >
                      {{ t('common.actions.save') }}
                    </v-btn>
                  </div>
                </v-form>

                <v-form class="pp-subcard" @submit.prevent="addSource('origin')">
                  <div class="pp-detail-stack">
                    <v-text-field
                      v-model="source.origin"
                      density="compact"
                      variant="outlined"
                      hide-details
                      :label="t('packageProxy.origin')"
                    />
                    <div class="pp-inline-add__controls">
                      <v-text-field
                        v-model="source.sha"
                        density="compact"
                        variant="outlined"
                        hide-details
                        label="SHA-256"
                      />
                      <v-btn
                        type="submit"
                        color="primary"
                        variant="flat"
                        :disabled="!source.origin || !source.sha"
                        :loading="saving"
                      >
                        {{ t('common.actions.save') }}
                      </v-btn>
                    </div>
                  </div>
                </v-form>
              </div>
            </v-window-item>

            <v-window-item value="preview">
              <v-form class="pp-subcard" @submit.prevent="preview">
                <div class="pp-inline-add__controls">
                  <v-text-field
                    v-model="sample"
                    density="compact"
                    variant="outlined"
                    hide-details
                    :label="t('packageProxy.preview')"
                    append-inner-icon="mdi-magnify"
                    @click:append-inner="preview"
                    @update:model-value="match = ''"
                  />
                  <v-btn type="submit" color="primary" variant="tonal" :loading="saving">
                    {{ $t('packageProxy.detailTabs.preview') }}
                  </v-btn>
                </div>
                <div v-if="match" class="pp-match-result mt-3">
                  <v-icon icon="mdi-check-circle-outline" size="18" color="success" />
                  <strong>{{ match }}</strong>
                </div>
              </v-form>
            </v-window-item>
          </v-window>
        </v-card-text>
      </v-card>
    </v-dialog>

    <GuardConfirmDialog
      v-if="confirmPreflight"
      v-model="confirmOpen"
      :preflight="confirmPreflight"
      :kind-label="t('packageProxy.cleanup.trigger')"
      :summary="t('packageProxy.cleanup.trigger')"
      @confirmed="completeConfirm"
      @cancelled="cancelConfirm"
    />

    <!-- 清理缓存对话框 -->
    <v-dialog v-model="cleanupDialog" max-width="460">
      <v-card class="pp-dialog-card">
        <v-card-title class="pp-dialog-header">
          <div class="pp-dialog-header__title">
            <v-icon icon="mdi-broom" size="20" color="warning" />
            <span>{{ t('packageProxy.cleanup.trigger') }}</span>
          </div>
          <v-btn icon="mdi-close" variant="text" size="small" @click="cleanupDialog = false" />
        </v-card-title>
        <v-divider />
        <v-card-text class="pp-dialog-body">
          <v-text-field
            v-model.number="cleanupMiB"
            type="number"
            min="0"
            step="1"
            density="compact"
            variant="outlined"
            :label="t('packageProxy.cleanupSize')"
          />
          <v-alert type="warning" variant="tonal" density="compact">
            {{ t('packageProxy.confirmCleanup') }}
          </v-alert>
        </v-card-text>
        <v-divider />
        <v-card-actions class="pp-dialog-actions">
          <v-spacer />
          <v-btn variant="text" @click="cleanupDialog = false">
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="error"
            variant="flat"
            :loading="cleanupRunning"
            :disabled="!validTarget"
            @click="confirmCleanup"
          >
            {{ t('packageProxy.cleanup.trigger') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 替换镜像凭证对话框 -->
    <v-dialog :model-value="!!rotationUrl" max-width="480" @update:model-value="closeRotation">
      <v-card class="pp-dialog-card">
        <v-card-title class="pp-dialog-header">
          <div class="pp-dialog-header__title">
            <v-icon icon="mdi-key-change" size="20" color="primary" />
            <span>{{ t('packageProxy.rotate') }}</span>
          </div>
          <v-btn icon="mdi-close" variant="text" size="small" @click="closeRotation" />
        </v-card-title>
        <v-divider />
        <v-form @submit.prevent="rotate">
          <v-card-text class="pp-dialog-body">
            <code class="pp-code-banner">{{ rotationUrl }}</code>
            <v-text-field
              v-model="account"
              density="compact"
              variant="outlined"
              autocomplete="off"
              :label="t('packageProxy.mirrorUser')"
            />
            <v-text-field
              v-model="secret"
              density="compact"
              variant="outlined"
              autocomplete="new-password"
              type="password"
              :label="t('packageProxy.mirrorSecret')"
            />
          </v-card-text>
          <v-divider />
          <v-card-actions class="pp-dialog-actions">
            <v-spacer />
            <v-btn variant="text" @click="closeRotation">
              {{ t('common.actions.cancel') }}
            </v-btn>
            <v-btn
              type="submit"
              color="primary"
              variant="flat"
              :disabled="!account.trim() || !secret.trim()"
              :loading="saving"
            >
              {{ t('common.actions.save') }}
            </v-btn>
          </v-card-actions>
        </v-form>
      </v-card>
    </v-dialog>

    <!-- 预热任务详情对话框 -->
    <v-dialog v-model="jobVisible" max-width="820">
      <v-card class="pp-dialog-card">
        <v-card-title class="pp-dialog-header">
          <div class="pp-dialog-header__title">
            <v-icon icon="mdi-fire" size="20" color="primary" />
            <span>{{ t('packageProxy.preheats.title') }} · {{ t('packageProxy.details') }}</span>
            <v-chip v-if="job" size="small" variant="tonal" :color="preheatStatusColor(job.status)">
              {{ t(`packageProxy.preheats.status.${job.status}`) }}
            </v-chip>
          </div>
          <v-btn icon="mdi-close" variant="text" size="small" @click="jobVisible = false" />
        </v-card-title>
        <v-divider />
        <v-card-text v-if="job" class="pp-dialog-body">
          <dl class="pp-preheat-meta">
            <div><dt>{{ t('packageProxy.preheats.fields.target') }}</dt><dd>{{ targetSummary(job) }}</dd></div>
            <div><dt>{{ t('packageProxy.preheats.fields.source') }}</dt><dd>{{ job.source_group || job.source_hosts?.join(', ') || t('packageProxy.preheats.autoSource') }}</dd></div>
            <div><dt>{{ t('packageProxy.preheats.fields.requester') }}</dt><dd>{{ job.requested_by_display || job.requested_by || '—' }}</dd></div>
            <div><dt>{{ t('packageProxy.preheats.fields.createdAt') }}</dt><dd>{{ displayDateTime(job.created_at) }}</dd></div>
          </dl>
          <h3 class="text-subtitle-2 mb-2">{{ t('packageProxy.preheats.fields.requirements') }}</h3>
          <div v-if="job.requirements?.length" class="pp-preheat-requirements">
            <code v-for="(req, index) in job.requirements" :key="index">{{ req.name }}{{ req.version }}{{ req.direct ? ` (${t('packageProxy.preheats.direct')})` : '' }}</code>
          </div>
          <p v-else class="text-medium-emphasis mb-3">{{ t('packageProxy.preheats.unknownRequirements') }}</p>
          <div class="pp-preheat-progress">
            <div class="d-flex align-center justify-space-between flex-wrap ga-2">
              <strong v-if="job.progress?.stage && !['cancel_requested', 'cancelled', 'succeeded'].includes(job.status)">{{ stageText(job) }}</strong>
              <span v-if="job.file_total">{{ t('packageProxy.preheats.fileProgress', { ready: job.file_ready || 0, total: job.file_total }) }}<span v-if="job.file_failed" class="text-error"> · {{ t('packageProxy.preheats.fileFailed', { count: job.file_failed }) }}</span></span>
            </div>
            <div v-if="job.progress?.package" class="text-body-2">{{ job.progress.package }} <span v-if="job.progress.filename">· {{ job.progress.filename }}</span></div>
            <div v-if="job.progress?.source" class="text-caption text-medium-emphasis">{{ job.progress.source }}</div>
            <v-progress-linear v-if="!isTerminal(job.status)" :aria-label="stageText(job)" :model-value="progressPercent(job)" :indeterminate="!job.file_total && !job.progress?.total_bytes" color="primary" class="my-2" height="5" />
            <div v-if="!isTerminal(job.status) && job.status !== 'cancel_requested' && job.progress?.stage === 'fetch_file'" class="d-flex justify-space-between flex-wrap ga-2 text-caption">
              <span v-if="job.progress.total_bytes">{{ formatBytes(transferBytes(job)) }} / {{ formatBytes(job.progress.total_bytes) }}</span>
              <span v-else>{{ formatBytes(transferBytes(job)) }}</span>
              <span v-if="transferRate(job)">{{ formatTransferRate(transferRate(job)!) }}<span v-if="transferEta(job)"> · {{ t('packageProxy.preheats.eta', { time: transferEta(job) }) }}</span></span>
            </div>
            <small v-if="jobLoadError" class="text-warning" role="status">{{ t('packageProxy.preheats.refreshFailed') }}</small>
            <small v-if="job.status === 'cancel_requested'">{{ t('packageProxy.preheats.cancelHint') }}</small>
          </div>
          <v-alert v-if="job.failure_code || job.failure_reason" type="error" variant="tonal" density="compact" class="mb-3">
            {{ failureText(job.failure_code || job.failure_reason || 'unknown') }}
            <div v-if="job.failure_kind" class="text-caption mt-1">{{ t(`packageProxy.preheats.diagnostic.${job.failure_kind}`) }}</div>
            <div v-if="job.failure_detail" class="text-caption mt-1 pp-preheat-failure-detail">{{ job.failure_detail }}</div>
            <div v-if="job.failure_exit_code !== undefined && job.failure_exit_code !== null" class="text-caption mt-1">{{ t('packageProxy.preheats.exitCode', { code: job.failure_exit_code }) }}</div>
            <div v-if="!job.progress?.stage" class="text-caption mt-1">{{ t('packageProxy.preheats.unknownFailureStage') }}</div>
          </v-alert>
          <h3 class="text-subtitle-2 mb-2">{{ t('packageProxy.preheats.filesTitle') }}</h3>
          <div v-if="job.items?.length" class="pp-job-items">
            <div v-for="row in job.items" :key="row.id || row.filename" class="pp-job-item">
              <div class="pp-preheat-summary">
                <strong>{{ row.canonical_name || row.filename }}</strong>
                <code class="pp-job-item__name">{{ row.filename }}</code>
                <small v-if="row.source || row.size_bytes">{{ row.source }} {{ row.size_bytes ? formatBytes(row.size_bytes) : '' }}</small>
              </div>
              <div class="pp-preheat-summary text-right">
                <v-chip size="small" variant="tonal" :color="preheatStatusColor(row.result)">{{ t(`packageProxy.preheats.item.${row.result}`) }}</v-chip>
                <small v-if="row.failure_code || row.failure_reason" class="text-error">{{ failureText(row.failure_code || row.failure_reason || 'unknown') }}</small>
              </div>
            </div>
          </div>
          <div v-else class="text-medium-emphasis text-body-2">{{ $t('packageProxy.preheats.itemsEmpty') }}</div>
          <details class="text-caption mt-4"><summary>{{ t('packageProxy.preheats.technical') }}</summary><div class="pp-preheat-summary"><code>{{ job.job_id }}</code><code v-if="job.technical_code">{{ job.technical_code }}</code></div></details>
        </v-card-text>
        <v-card-text v-else class="pp-dialog-body" role="status">{{ jobLoadError ? t('packageProxy.preheats.refreshFailed') : t('common.feedback.loading') }}</v-card-text>
        <v-divider />
        <v-card-actions class="pp-dialog-actions">
          <v-spacer />
          <v-btn v-if="job && canPreheat && canCancelPreheat(job)" color="error" variant="text" :disabled="saving" @click="cancelPreheat(job.job_id)">{{ t('packageProxy.preheats.cancel') }}</v-btn>
          <v-btn v-if="job && canPreheat && canRetryPreheat(job)" color="primary" variant="text" :disabled="saving" @click="retry(job.job_id)">{{ t('packageProxy.retry') }}</v-btn>
          <v-btn variant="text" @click="jobVisible = false">{{ t('common.actions.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- 预热创建对话框 -->
    <v-dialog v-model="preheatDialog" max-width="560">
      <v-card class="pp-dialog-card">
        <v-card-title class="pp-dialog-header">
          <div class="pp-dialog-header__title">
            <v-icon icon="mdi-fire" size="20" color="primary" />
            <span>{{ $t('packageProxy.preheats.createTitle') }}</span>
          </div>
          <v-btn icon="mdi-close" variant="text" size="small" @click="preheatDialog = false" />
        </v-card-title>
        <v-divider />
        <v-form @submit.prevent="submitPreheat">
          <v-card-text class="pp-dialog-body">
            <div class="pp-form-grid">
              <v-select
                v-model="target.architecture"
                density="compact"
                variant="outlined"
                :items="['x86_64', 'aarch64', 'loongarch64']"
                :label="t('packageProxy.arch')"
              />
              <v-text-field
                v-model="target.python_version"
                density="compact"
                variant="outlined"
                label="Python"
              />
            </div>
            <v-text-field
              v-if="target.architecture !== 'loongarch64'"
              v-model.trim="targetGlibcVersion"
              name="glibc_version"
              density="compact"
              variant="outlined"
              autocomplete="off"
              spellcheck="false"
              maxlength="4"
              pattern="2\.([2-9][0-9]|1[7-9])"
              :label="t('packageProxy.preheats.fields.glibc')"
              :hint="t('packageProxy.preheats.fields.glibcHint')"
              persistent-hint
            />
            <v-textarea
              v-model="preheatForm.requirements_text"
              density="compact"
              variant="outlined"
              :label="$t('packageProxy.preheats.fields.requirements')"
              placeholder="requests==2.31.0"
              rows="5"
              :rules="[v => !!v.trim() || $t('common.validation.required')]"
            />

          </v-card-text>
          <v-divider />
          <v-card-actions class="pp-dialog-actions">
            <v-spacer />
            <v-btn variant="text" @click="preheatDialog = false">
              {{ $t('common.actions.close') }}
            </v-btn>
            <v-btn color="primary" variant="flat" type="submit" :loading="saving">
              {{ $t('common.actions.confirm') }}
            </v-btn>
          </v-card-actions>
        </v-form>
      </v-card>
    </v-dialog>

    <!-- 删除确认 -->
    <v-dialog v-model="deleteDialog" max-width="440">
      <v-card class="pp-dialog-card">
        <v-card-title class="pp-dialog-header">
          <div class="pp-dialog-header__title">
            <v-icon icon="mdi-alert-circle-outline" size="20" color="error" />
            <span>{{ $t('packageProxy.groups.deleteTitle') }}</span>
          </div>
          <v-btn icon="mdi-close" variant="text" size="small" @click="deleteDialog = false" />
        </v-card-title>
        <v-divider />
        <v-card-text class="pp-dialog-body">
          {{ $t('packageProxy.groups.deleteConfirm', { name: deletingGroup?.name }) }}
        </v-card-text>
        <v-divider />
        <v-card-actions class="pp-dialog-actions">
          <v-spacer />
          <v-btn variant="text" @click="deleteDialog = false">
            {{ $t('common.actions.close') }}
          </v-btn>
          <v-btn color="error" variant="flat" :loading="saving" @click="doDeleteGroup">
            {{ $t('common.actions.delete') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </section>
</template>

<script setup lang="ts">
import StateIllustration from '@/components/common/StateIllustration.vue'
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { PollingClient } from '@/shared/polling'
import GuardConfirmDialog from '@/features/guard-cards/surfaces/GuardConfirmDialog.vue'
import { useGuard } from '@/views/guard/composables/useGuard'
import { useI18n } from 'vue-i18n'
import packageProxyApi from '@/shared/api/package_proxy'
import { hasPermission } from '@/shared/session/user'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { showRequestError } from '@/scripts/utils/apiError'
import message from '@/scripts/utils/message'
import { fetchCacheFilePage } from './cacheFilePagination'

interface SourceGroupRow {
  group_id: string
  name: string
  enabled: boolean
  is_default: boolean
  policy_revision: number
  index_hosts: string[]
  file_hosts: string[]
  mirror_count: number
  mirror_urls?: string[]
}

interface MirrorRow {
  index_url: string
  enabled: boolean
  health_status: string
  has_credentials: boolean
}

interface GroupDetail {
  group_id: string
  name: string
  enabled: boolean
  is_default: boolean
  policy_revision: number
  mirrors: MirrorRow[]
}

interface PreheatRow {
  job_id: string
  status: string
  requested_by: string
  requested_by_display?: string
  created_at: string
  requirements?: { name: string; version: string; direct: boolean }[]
  requirement_count?: number
  target?: Record<string, string>
  source_group?: string
  source_hosts?: string[]
  progress?: { stage: string; package: string; filename: string; source: string; downloaded_bytes: number; total_bytes: number; received_bytes?: number; download_bps?: number; sampled_at?: string; shared?: boolean }
  file_total?: number
  file_ready?: number
  file_failed?: number
  failure_code?: string
  technical_code?: string
  failure_detail?: string
  failure_exit_code?: number
  failure_kind?: 'missing_distribution' | 'dependency_conflict' | 'resolver_failed'
  can_cancel?: boolean
  can_retry?: boolean
}

interface UsageInfo {
  used_bytes: number
  max_cache_bytes: number
  lru_eviction_enabled: boolean
  ready_files: number
  locked_files: number
}

const { t } = useI18n()
const loading = ref(false)
const saving = ref(false)
const filesLoading = ref(false)
const errorMessage = ref('')
const groups = ref<SourceGroupRow[]>([])
const preheats = ref<PreheatRow[]>([])
const usage = ref<UsageInfo | null>(null)
const detail = ref<GroupDetail | null>(null)
const detailDialog = ref(false)
const detailTab = ref('mirrors')

const canRead = computed(() => hasPermission('package_proxy.read'))
const canConfigure = computed(() => hasPermission('package_proxy.configure'))
const canPreheat = computed(() => hasPermission('package_proxy.preheat'))
const canCleanup = computed(() => hasPermission('package_proxy.cleanup'))

const usagePercent = computed(() => {
  const max = usage.value?.max_cache_bytes ?? 0
  const used = usage.value?.used_bytes ?? 0
  if (!max || max <= 0) return 0
  return Math.min(100, Math.round((used / max) * 1000) / 10)
})

const usageBarColor = computed(() => {
  if (usagePercent.value >= 90) return 'error'
  if (usagePercent.value >= 75) return 'warning'
  return 'primary'
})

const preheatHeaders = computed(() => [
  { title: t('packageProxy.preheats.fields.requirements'), key: 'requirements', sortable: false },
  { title: t('packageProxy.preheats.fields.target'), key: 'target', sortable: false },
  { title: t('packageProxy.preheats.fields.progress'), key: 'progress', sortable: false },
  { title: t('packageProxy.preheats.fields.status'), key: 'status' },
  { title: t('packageProxy.preheats.fields.createdAt'), key: 'created_at' },
  { title: t('common.fields.actions'), key: 'actions', sortable: false },
])

function groupAddresses(group: SourceGroupRow) {
  return [{ label: 'index-url', values: group.mirror_urls ?? [] }]
}

const groupDialog = ref(false)
const editingGroup = ref<SourceGroupRow | null>(null)
const groupFormModel = reactive({ group_id: '', name: '', urls: '', enabled: true, is_default: false })

const preheatDialog = ref(false)
const preheatForm = reactive({ requirements_text: '', idempotency_key: '' })

const deleteDialog = ref(false)
const deletingGroup = ref<SourceGroupRow | null>(null)
const cleanupRunning = ref(false)

const displayDateTime = (value: string | null | undefined) =>
  displayBrowserDateTime(value, value || '-')

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

function preheatStatusColor(status: string): string {
  if (status === 'succeeded' || status === 'skipped') return 'success'
  if (status === 'failed') return 'error'
  if (status === 'partial') return 'warning'
  if (status === 'cancelled') return 'grey'
  return 'info'
}

function healthColor(status: string): string {
  if (status === 'healthy') return 'success'
  if (status === 'degraded') return 'warning'
  if (status === 'down') return 'error'
  return 'grey'
}

function isTerminal(status: string): boolean {
  return ['succeeded', 'failed', 'cancelled', 'partial'].includes(status)
}

function requirementSummary(row: PreheatRow): string {
  const items = row.requirements || []
  if (!items.length) return t('packageProxy.preheats.unknownRequirements')
  const first = items.slice(0, 2).map(req => `${req.name}${req.version || ''}`).join(', ')
  const remainder = (row.requirement_count || items.length) - Math.min(2, items.length)
  return remainder > 0 ? `${first} +${remainder}` : first
}
function targetSummary(row: PreheatRow): string {
  const target = row.target || {}
  return [target.platform, target.architecture, target.python_version ? `Python ${target.python_version}` : ''].filter(Boolean).join(' · ') || '—'
}
function stageText(row: PreheatRow): string {
  if (['cancel_requested', 'cancelled', 'succeeded'].includes(row.status)) return t(`packageProxy.preheats.status.${row.status}`)
  if (row.progress?.stage === 'fetch_file' && transferRate(row)) return t('packageProxy.preheats.downloadActive')
  if (row.progress?.stage === 'fetch_file' && row.progress.shared) return t('packageProxy.preheats.waitingShared')
  return row.progress?.stage ? t(`packageProxy.preheats.stage.${row.progress.stage}`) : t(`packageProxy.preheats.status.${row.status}`)
}
function progressPercent(row: PreheatRow): number {
  if (row.progress?.stage === 'fetch_file' && row.progress.total_bytes) return Math.min(100, transferBytes(row) / row.progress.total_bytes * 100)
  if (row.progress?.stage === 'read_cache') return 100
  if (row.file_total) return Math.min(100, ((row.file_ready || 0) + (row.file_failed || 0)) / row.file_total * 100)
  return 0
}
function transferBytes(row: PreheatRow): number {
  return Math.min(row.progress?.total_bytes || Number.MAX_SAFE_INTEGER, Math.max(row.progress?.downloaded_bytes || 0, row.progress?.received_bytes || 0))
}
function transferRate(row: PreheatRow): number | undefined {
  const progress = row.progress
  const age = progress?.sampled_at ? sampleClock.value - Date.parse(progress.sampled_at) : Infinity
  if (isTerminal(row.status) || row.status === 'cancel_requested' || progress?.stage !== 'fetch_file' || !Number.isFinite(age) || age > 3000 || age < -3000) return
  if (Number.isFinite(progress.download_bps) && (progress.download_bps || 0) > 0) return progress.download_bps
}
function formatTransferRate(bytes: number): string {
  const mib = 1024 * 1024
  return bytes >= mib ? `${(bytes / mib).toFixed(1)} MiB/s` : `${(bytes / 1024).toFixed(1)} KiB/s`
}
function transferEta(row: PreheatRow): string | undefined {
  const rate = transferRate(row)
  if (!rate || !row.progress?.total_bytes || transferBytes(row) >= row.progress.total_bytes) return
  const seconds = Math.ceil((row.progress.total_bytes - transferBytes(row)) / rate)
  if (!Number.isFinite(seconds) || seconds < 1) return
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}
function failureText(code: string): string {
  const known = ['timeout', 'capacity', 'worker_interrupted', 'dependency_resolution', 'source_unavailable', 'storage_unavailable', 'queue_unavailable', 'verification_failed', 'unknown']
  return t(`packageProxy.preheats.errors.${known.includes(code) ? code : code.toLowerCase().includes('timeout') ? 'timeout' : 'unknown'}`)
}
function canCancelPreheat(row: PreheatRow): boolean {
  return row.can_cancel ?? ['queued', 'resolving', 'downloading'].includes(row.status)
}
function canRetryPreheat(row: PreheatRow): boolean {
  return row.can_retry ?? ['failed', 'partial'].includes(row.status)
}
function openPreheat() {
  preheatForm.idempotency_key = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
  preheatDialog.value = true
}


async function loadPage(): Promise<void> {
  if (!canRead.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    const [groupsResp, preheatsResp, usageResp] = await Promise.all([
      packageProxyApi.listGroups(),
      packageProxyApi.listPreheats(),
      packageProxyApi.getUsage(),
    ])
    groups.value = (groupsResp.data ?? []) as SourceGroupRow[]
    preheats.value = (preheatsResp.data ?? []) as PreheatRow[]
    usage.value = (usageResp.data ?? null) as UsageInfo | null
    if (cacheOpen.value) await loadFiles(requestedFilePage)
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
    errorMessage.value = t('packageProxy.loadFailed')
  } finally {
    loading.value = false
  }
}

function openGroupDialog(group?: SourceGroupRow): void {
  editingGroup.value = group ?? null
  groupFormModel.group_id = group?.group_id ?? ''
  groupFormModel.urls = group?.mirror_urls?.join('\n') ?? ''
  groupFormModel.name = group?.name ?? ''
  groupFormModel.enabled = group?.enabled ?? true
  groupFormModel.is_default = group?.is_default ?? false
  groupDialog.value = true
}

async function submitGroup(): Promise<void> {
  saving.value = true
  try {
    const urls = groupFormModel.urls.trim().split(/\s+/).filter(Boolean)
    const same = (left: string[], right: string[]) => JSON.stringify([...new Set(left)].sort()) === JSON.stringify([...new Set(right)].sort())
    if (editingGroup.value) {
      const original = editingGroup.value
      await packageProxyApi.updateGroup(original.group_id, {
        expected_revision: original.policy_revision,
        ...(original.mirror_urls && !same(urls, original.mirror_urls) ? { index_urls: urls } : {}),
        name: groupFormModel.name,
        enabled: groupFormModel.enabled,
        is_default: groupFormModel.is_default,
      })
    } else {
      await packageProxyApi.createGroup({
        group_id: groupFormModel.group_id,
        index_urls: urls,
        name: groupFormModel.name,
        enabled: groupFormModel.enabled,
        is_default: groupFormModel.is_default,
      })
    }
    groupDialog.value = false
    message.showSuccess(null, t('common.feedback.success'))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

async function openGroupDetail(groupId: string): Promise<void> {
  try {
    Object.assign(source, { url: '', pattern: '', origin: '', sha: '' })
    match.value = ''
    detailTab.value = 'mirrors'
    const resp = await packageProxyApi.getGroupDetail(groupId)
    detail.value = resp.data as GroupDetail
    detailDialog.value = true
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  }
}

function confirmDeleteGroup(group: SourceGroupRow): void {
  deletingGroup.value = group
  deleteDialog.value = true
}

async function doDeleteGroup(): Promise<void> {
  if (!deletingGroup.value) return
  saving.value = true
  try {
    await packageProxyApi.deleteGroup(deletingGroup.value.group_id)
    deleteDialog.value = false
    message.showSuccess(null, t('common.feedback.success'))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

async function submitPreheat(): Promise<void> {
  saving.value = true
  try {
    await packageProxyApi.createPreheat({
      target: {
        ...target,
        ...(target.architecture !== 'loongarch64' && targetGlibcVersion.value
          ? { glibc_version: targetGlibcVersion.value }
          : {}),
      },
      requirements_text: preheatForm.requirements_text,
      idempotency_key: preheatForm.idempotency_key,
    })
    preheatDialog.value = false
    preheatForm.requirements_text = ''
    message.showSuccess(null, t('packageProxy.preheats.created'))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

async function refreshPreheat(jobId: string) {
  if (jobVisible.value && selectedJob.value === jobId) restartJobUpdates()
  await loadPage()
}
async function cancelPreheat(jobId: string): Promise<void> {
  if (saving.value) return
  saving.value = true
  try {
    const { data } = await packageProxyApi.preheatAction(jobId, 'cancel')
    if (data.accepted) message.showSuccess(null, t(data.status === 'cancelled' ? 'packageProxy.preheats.status.cancelled' : 'packageProxy.preheats.cancelRequested'))
    else showRequestError(message, null, new Error(t('packageProxy.preheats.statusChanged')), t('packageProxy.preheats.statusChanged'))
    await refreshPreheat(jobId)
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

const { run, confirmPreflight, confirmOpen, completeConfirm, cancelConfirm } = useGuard()
const cleanupMiB = ref(0)
const validTarget = computed(() => Number.isInteger(cleanupMiB.value) && cleanupMiB.value >= 0 &&
  Number.isSafeInteger(cleanupMiB.value * 1048576))
const cleanupTicket = ref('')
let cleanupDeadline = 0
const cacheOpen = ref(false)
async function confirmCleanup(): Promise<void> {
  if (cleanupRunning.value || cleanupTicket.value || !validTarget.value) return
  cleanupDialog.value = false
  cleanupRunning.value = true
  try {
    const payload = { target_free_bytes: cleanupMiB.value * 1048576 }
    const submit = async (token?: string) => {
      const { data } = await packageProxyApi.triggerCleanup(payload, token)
      if (data.pending_approval) {
        message.showSuccess(null, t('packageProxy.pendingApproval'))
        return
      }
      if (!data.accepted || !data.ticket) throw new Error(t('common.feedback.operationFailed'))
      cleanupTicket.value = data.ticket
      cleanupDeadline = Date.now() + 300000
      message.showSuccess(null, t('packageProxy.cleanup.accepted'))
    }
    const result = await run({ kind: 'package_proxy.cleanup', payload,
      submit: receipt => submit(receipt.token), submitPending: () => submit() })
    if (result.state === 'denied') throw new Error(result.message)
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    cleanupRunning.value = false
  }
}

interface CacheFile { id: string; filename: string; size: number; locked: boolean; locked_by_plugins?: string[] }
interface JobDetail extends PreheatRow { failure_reason?: string; items: { id?: string; canonical_name?: string; filename: string; result: string; failure_reason?: string; failure_code?: string; source?: string; size_bytes?: number }[] }
const canLock = computed(() => hasPermission('package_proxy.lock'))
const target = reactive({ platform: 'linux', architecture: 'x86_64', python_version: '3.11' })
const targetGlibcVersion = ref('')
const source = reactive({ url: '', pattern: '', origin: '', sha: '' })
const sample = ref('')
const match = ref('')
const capacity = ref(0)
const autoClean = ref(true)
const files = ref<CacheFile[]>([])
const filePage = ref(1)
const fileHasMore = ref(false)
const query = ref('')
let appliedQuery = ''
let requestedFilePage = 1
let fileRequest: AbortController | undefined
const job = ref<JobDetail>()
const jobVisible = ref(false)
const selectedJob = ref('')
const jobLoadError = ref(false)
const sampleClock = ref(Date.now())
let sampleTimer: ReturnType<typeof setInterval> | undefined
let jobTimer: ReturnType<typeof setTimeout> | undefined
let jobRequest: AbortController | undefined
let jobGeneration = 0
function stopJobUpdates() {
  jobGeneration++
  if (jobTimer) clearTimeout(jobTimer)
  jobTimer = undefined
  jobRequest?.abort()
  jobRequest = undefined
  if (sampleTimer) clearInterval(sampleTimer)
  sampleTimer = undefined
}
function restartJobUpdates() {
  stopJobUpdates()
  const id = selectedJob.value
  if (!jobVisible.value || !id || document.hidden || !canRead.value) return
  const generation = jobGeneration
  sampleClock.value = Date.now()
  sampleTimer = setInterval(() => { sampleClock.value = Date.now() }, 1000)
  const tick = async () => {
    if (generation !== jobGeneration || !jobVisible.value || document.hidden || !canRead.value) return
    const controller = new AbortController()
    jobRequest = controller
    try {
      const { data } = await packageProxyApi.getPreheatDetail(id, controller.signal)
      if (controller.signal.aborted || generation !== jobGeneration || selectedJob.value !== id || data.job_id !== id) return
      job.value = data
      sampleClock.value = Date.now()
      jobLoadError.value = false
      if (isTerminal(data.status)) { if (sampleTimer) clearInterval(sampleTimer); sampleTimer = undefined; return }
    } catch {
      if (controller.signal.aborted || generation !== jobGeneration) return
      jobLoadError.value = true
    } finally { if (jobRequest === controller) jobRequest = undefined }
    if (generation === jobGeneration && jobVisible.value && !document.hidden) jobTimer = setTimeout(tick, 1000)
  }
  void tick()
}
function onVisibility() {
  if (document.hidden) stopJobUpdates()
  else if (jobVisible.value && (!job.value || !isTerminal(job.value.status))) restartJobUpdates()
}
watch(jobVisible, visible => { if (!visible) stopJobUpdates() }, { flush: 'sync' })
const cleanupDialog = ref(false)
const rotationUrl = ref('')
const account = ref('')
const secret = ref('')
function closeRotation() {
  rotationUrl.value = account.value = secret.value = ''
}
function rotate() {
  const group = detail.value
  if (!group || !rotationUrl.value || !canConfigure.value) return
  return action(async () => {
    try {
      await packageProxyApi.rotateMirror(group.group_id, {
        index_url: rotationUrl.value, expected_revision: group.policy_revision,
        username: account.value, secret: secret.value,
      })
      message.showSuccess(null, t('common.feedback.success'))
    } finally {
      closeRotation()
      await openGroupDetail(group.group_id)
      await loadPage()
    }
  })
}

async function action(fn: () => Promise<void>) {
  if (saving.value) return
  saving.value = true
  try { await fn() }
  catch (error) { showRequestError(message, null, error, t('common.feedback.operationFailed')) }
  finally { saving.value = false }
}

function addSource(kind: 'mirror' | 'rule' | 'origin') {
  const group_id = detail.value?.group_id
  if (!group_id) return
  return action(async () => {
    if (kind === 'mirror') await packageProxyApi.createMirror(group_id, { index_url: source.url.trim() })
    if (kind === 'rule') await packageProxyApi.createRule({ group_id, rule_kind: 'package_rule', package_pattern: source.pattern.trim() })
    if (kind === 'origin') await packageProxyApi.createOrigin({ group_id, url: source.origin.trim(), sha256: source.sha.trim() })
    message.showSuccess(null, t('common.feedback.success'))
    await openGroupDetail(group_id)
    await loadPage()
  })
}

function preview() {
  match.value = ''
  const input = sample.value.trim()
  if (!input) return
  return action(async () => {
    const response = await packageProxyApi.match(input)
    if (sample.value.trim() === input && detailDialog.value) match.value = response.data.name
  })
}
function showJob(id: string) {
  stopJobUpdates()
  selectedJob.value = id
  job.value = undefined
  jobLoadError.value = false
  jobVisible.value = true
  restartJobUpdates()
}
function retry(id: string) {
  return action(async () => { await packageProxyApi.preheatAction(id, 'retry'); await refreshPreheat(id) })
}
async function loadFiles(page: number, search = appliedQuery) {
  fileRequest?.abort()
  const controller = new AbortController()
  fileRequest = controller
  if (appliedQuery !== search) {
    files.value = []
    filePage.value = 1
    fileHasMore.value = false
  }
  appliedQuery = search
  requestedFilePage = Math.max(1, page)
  filesLoading.value = true
  try {
    const result = await fetchCacheFilePage<CacheFile>(requestedFilePage, async (page, size) => {
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError')
      const response = await packageProxyApi.artifacts(search, page, size, controller.signal)
      return response.data
    })
    if (fileRequest !== controller || controller.signal.aborted || !cacheOpen.value) return
    files.value = result.rows
    filePage.value = requestedFilePage = result.page
    fileHasMore.value = result.hasMore
  } catch (error) {
    if (fileRequest === controller && !controller.signal.aborted) {
      showRequestError(message, null, error, t('common.feedback.operationFailed'))
    }
  } finally {
    if (fileRequest === controller) {
      fileRequest = undefined
      filesLoading.value = false
    }
  }
}
function searchFiles() {
  void loadFiles(1, query.value.trim())
}
function handleClearQuery() {
  query.value = ''
  searchFiles()
}
function toggleCachePanel() {
  cacheOpen.value = !cacheOpen.value
  if (!cacheOpen.value) {
    fileRequest?.abort()
    return
  }
  capacity.value = (usage.value?.max_cache_bytes ?? 0) / 1073741824
  autoClean.value = usage.value?.lru_eviction_enabled ?? true
  searchFiles()
}
function toggleLock(file: CacheFile) {
  if (file.locked_by_plugins?.length) return
  return action(async () => {
    if (file.locked) await packageProxyApi.unlockArtifact(file.id)
    else await packageProxyApi.lockArtifact(file.id)
    await loadFiles(requestedFilePage)
    usage.value = (await packageProxyApi.getUsage()).data
  })
}
function savePolicy() {
  return action(async () => {
    await packageProxyApi.updatePolicy({ max_cache_bytes: Math.round(capacity.value * 1073741824), lru_eviction_enabled: autoClean.value })
    usage.value = (await packageProxyApi.getUsage()).data
    if (cacheOpen.value) await loadFiles(requestedFilePage)
    message.showSuccess(null, t('common.feedback.success'))
  })
}
const cleanupUpdates = new PollingClient(async signal => {
  if (Date.now() > cleanupDeadline) {
    cleanupTicket.value = ''
    showRequestError(message, null, new Error(t('packageProxy.cleanupTimeout')), t('packageProxy.cleanupTimeout'))
    return
  }
  const { data } = await packageProxyApi.cleanupResult(cleanupTicket.value, signal)
  if (signal.aborted || data.status === 'pending') return
  cleanupTicket.value = ''
  if (data.status === 'done') {
    const summary = t('packageProxy.cleanupResult', { count: data.evicted, size: formatBytes(data.freed_bytes), failed: data.failed_skipped })
    if (data.failed_skipped) showRequestError(message, null, new Error(summary), summary)
    else message.showSuccess(null, summary)
  } else {
    showRequestError(message, null, new Error(t('common.feedback.operationFailed')), t('common.feedback.operationFailed'))
  }
  await loadPage()
}, { interval: 3000, enabled: () => !!cleanupTicket.value && !document.hidden && canCleanup.value && !saving.value })
const updates = new PollingClient(async signal => {
  const rows = preheats.value
  const list = await packageProxyApi.listPreheats({}, signal)
  if (signal.aborted || !canRead.value || rows !== preheats.value || loading.value || saving.value) return
  preheats.value = list.data
  sampleClock.value = Date.now()
}, {
  interval: 5000,
  enabled: () => !document.hidden && canRead.value && !loading.value && !saving.value &&
    preheats.value.some(row => !isTerminal(row.status)),
})
const cacheUpdates = new PollingClient(async signal => {
  const previous = usage.value
  const { data } = await packageProxyApi.getUsage(signal)
  if (signal.aborted || !cacheOpen.value || filesLoading.value || loading.value || saving.value || usage.value !== previous) return
  usage.value = data
  if (data.ready_files !== previous?.ready_files) await loadFiles(requestedFilePage)
}, { interval: 15000, enabled: () => cacheOpen.value && canRead.value && !document.hidden && !filesLoading.value && !loading.value && !saving.value })
onMounted(() => { void loadPage(); updates.start(); cleanupUpdates.start(); cacheUpdates.start(); document.addEventListener('visibilitychange', onVisibility) })
onUnmounted(() => { stopJobUpdates(); document.removeEventListener('visibilitychange', onVisibility); updates.stop(); cleanupUpdates.stop(); cacheUpdates.stop(); fileRequest?.abort(); cancelConfirm(); closeRotation() })
</script>

<style scoped>
.package-proxy-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.pp-page__subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.62);
  line-height: 1.4;
}

.pp-skeleton-stack {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.pp-panel,
.pp-overview-panel {
  overflow: clip;
}

.pp-overview-panel {
  padding: 0;
}

.pp-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 1px;
  background: rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
}

.pp-kpi-tile {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-block: 18px;
  padding-inline: 20px;
  background: rgb(var(--v-theme-surface));
  min-inline-size: 0;
}

.pp-kpi-tile__icon {
  display: grid;
  place-items: center;
  inline-size: 40px;
  block-size: 40px;
  flex: 0 0 auto;
  border-radius: 10px;
}

.pp-kpi-tile__icon--primary {
  background: rgba(var(--v-theme-primary), 0.14);
  color: rgb(var(--v-theme-primary));
}

.pp-kpi-tile__icon--info {
  background: rgba(var(--v-theme-info), 0.14);
  color: rgb(var(--v-theme-info));
}

.pp-kpi-tile__icon--success {
  background: rgba(var(--v-theme-success), 0.14);
  color: rgb(var(--v-theme-success));
}

.pp-kpi-tile__icon--warning {
  background: rgba(var(--v-theme-warning), 0.14);
  color: rgb(var(--v-theme-warning));
}

.pp-kpi-tile__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-inline-size: 0;
}

.pp-kpi-tile__label {
  font-size: 12px;
  font-weight: 500;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.pp-kpi-tile__value {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
  color: rgb(var(--v-theme-on-surface));
}

.pp-storage-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-block: 14px;
  padding-inline: 20px;
  border-block-start: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  background: rgba(var(--v-theme-on-surface), 0.02);
}

.pp-storage-bar__meter {
  flex: 1 1 280px;
  min-inline-size: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pp-storage-bar__meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
}

.pp-storage-bar__title {
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.pp-storage-bar__ratio {
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), 0.66);
}

.pp-storage-bar__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  flex: 0 0 auto;
}

.pp-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-block: 14px;
  padding-inline: 20px;
  border-block-end: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
}

.pp-section-header__left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-inline-size: 0;
}

.pp-section-header__icon {
  color: rgba(var(--v-theme-on-surface), 0.68);
  flex: 0 0 auto;
}

.pp-section-title {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
  line-height: 1.3;
  color: rgb(var(--v-theme-on-surface));
}

.pp-count-chip {
  font-variant-numeric: tabular-nums;
}

.pp-groups-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 16px;
  padding: 20px;
}

.pp-group-card {
  container: group-card / inline-size;
  grid-row: span 3;
  display: grid;
  grid-template-rows: auto 1fr auto;
  grid-template-rows: subgrid;
  row-gap: 0;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.14));
  border-radius: calc(var(--sm-radius, 10px) - 2px);
  background: rgba(var(--v-theme-on-surface), 0.025);
  overflow: clip;
}

.pp-group-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding-block: 16px 12px;
  padding-inline: 18px;
}

.pp-group-card__heading {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-inline-size: 0;
}

.pp-group-card__title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-inline-size: 0;
}

.pp-group-card__name {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pp-group-card__id {
  align-self: flex-start;
  padding-block: 2px;
  padding-inline: 7px;
  border-radius: 5px;
  font-size: 12px;
  line-height: 1.4;
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgba(var(--v-theme-on-surface), 0.72);
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pp-group-card__meta {
  display: grid;
  gap: 12px;
  margin: 0;
  padding-block: 4px 16px;
  padding-inline: 18px;
}
.pp-group-address {
  display: grid;
  gap: 4px;
  min-inline-size: 0;
}
.pp-group-address dt {
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 13px;
  font-weight: 600;
}
.pp-group-address dd {
  display: grid;
  gap: 3px;
  margin: 0;
  min-inline-size: 0;
}
.pp-group-address code {
  display: block;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.pp-group-address summary {
  color: rgb(var(--v-theme-primary));
  font-size: 12px;
  cursor: pointer;
}
@container group-card (inline-size > 540px) {
  .pp-group-address {
    grid-template-columns: minmax(0, 8rem) minmax(0, 1fr);
    gap: 12px;
  }
}

.pp-group-card__footer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-block: 10px;
  padding-inline: 16px;
  border-block-start: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.1));
  background: rgba(var(--v-theme-surface), 0.45);
}

.pp-group-card__more {
  margin-inline-start: auto;
}

.pp-cache-toggle {
  inline-size: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-block: 14px;
  padding-inline: 20px;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: start;
}

.pp-cache-toggle:hover {
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.pp-cache-toggle:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: -2px;
}

.pp-cache-toggle__right {
  display: flex;
  align-items: center;
  gap: 6px;
  color: rgba(var(--v-theme-on-surface), 0.62);
}

.pp-cache-toggle__hint {
  font-size: 12px;
}

.pp-cache-toggle__chevron {
  transition: transform 0.2s ease;
}

.pp-cache-toggle__chevron--open {
  transform: rotate(180deg);
}

.pp-cache-body {
  padding: 20px;
  border-block-start: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.12));
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.pp-policy-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding-block: 12px;
  padding-inline: 16px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.1));
}

.pp-policy-bar__label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.78);
}

.pp-policy-bar__input {
  flex: 1 1 200px;
  max-inline-size: 260px;
}

.pp-policy-bar__switch {
  flex: 0 0 auto;
}

.pp-policy-bar__submit {
  margin-inline-start: auto;
}

.pp-cache-search {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pp-file-list {
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.1));
  border-radius: 8px;
  overflow: clip;
}

.pp-file-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-block: 10px;
  padding-inline: 14px;
  border-block-end: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.08));
}

.pp-file-row:last-child {
  border-block-end: 0;
}

.pp-file-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.pp-file-row__main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-inline-size: 0;
  max-inline-size: 100%;
  flex: 1 1 auto;
}

.pp-file-row__icon {
  color: rgba(var(--v-theme-on-surface), 0.56);
  flex: 0 0 auto;
}

.pp-file-row__name {
  font-size: 13px;
  color: rgb(var(--v-theme-on-surface));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pp-file-row__meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
}

.pp-plugin-lock {
  max-inline-size: min(260px, 46vw);
}

.pp-plugin-lock :deep(.v-chip__content) {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pp-file-row__size {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), 0.66);
}

.pp-pagination {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.pp-pagination__label {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), 0.68);
}

.pp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding-block: 36px;
  padding-inline: 20px;
  text-align: center;
}

.pp-empty--compact {
  padding-block: 24px;
}

.pp-empty__text {
  margin: 0;
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.pp-table-wrap {
  overflow-x: auto;
  overscroll-behavior-x: contain;
}

.pp-preheat-table {
  background: transparent;
}
.pp-preheat-summary { display: flex; flex-direction: column; gap: 3px; min-width: 130px; max-width: min(320px, 65vw); white-space: normal; overflow-wrap: anywhere; }
.pp-preheat-summary small { color: rgb(var(--v-theme-on-surface-variant)); }
.pp-preheat-meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 10px 16px; margin-bottom: 16px; }
.pp-preheat-meta dt { font-size: 12px; color: rgb(var(--v-theme-on-surface-variant)); }
.pp-preheat-meta dd { margin: 0; overflow-wrap: anywhere; }
.pp-preheat-requirements { display: flex; flex-direction: column; gap: 3px; max-height: 180px; overflow: auto; padding: 10px; margin-bottom: 14px; background: rgba(var(--v-theme-surface-variant), .3); }
.pp-preheat-progress { padding: 10px 0; margin-bottom: 12px; overflow-wrap: anywhere; }
.pp-preheat-failure-detail { white-space: pre-line; overflow-wrap: anywhere; }


.pp-preheat-table :deep(th),
.pp-preheat-table :deep(td) {
  white-space: nowrap;
}

.pp-tabular {
  font-variant-numeric: tabular-nums;
}

.pp-row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pp-dialog-card {
  overflow: clip;
}

.pp-dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-block: 14px;
  padding-inline: 20px;
}

.pp-dialog-header__title {
  display: flex;
  align-items: center;
  gap: 10px;
  min-inline-size: 0;
  font-size: 16px;
  font-weight: 650;
}

.pp-dialog-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pp-dialog-actions {
  padding-block: 12px;
  padding-inline: 20px;
}

.pp-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.pp-switch-row {
  display: flex;
  flex-wrap: wrap;
  gap: 16px 24px;
}

.pp-mirror-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-block-size: 280px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

.pp-mirror-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-block: 10px;
  padding-inline: 12px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.1));
}

.pp-mirror-row__main {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-inline-size: 0;
  flex: 1 1 auto;
}

.pp-mirror-row__url {
  font-size: 13px;
  word-break: break-all;
  color: rgb(var(--v-theme-on-surface));
}

.pp-mirror-row__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pp-inline-add {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.1));
}

.pp-inline-add__label {
  font-size: 12px;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.68);
}

.pp-inline-add__controls {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pp-detail-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pp-subcard {
  padding: 14px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.025);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.1));
}

.pp-match-result {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: rgb(var(--v-theme-on-surface));
}

.pp-code-banner {
  display: block;
  padding-block: 8px;
  padding-inline: 12px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  font-size: 12px;
  word-break: break-all;
  color: rgba(var(--v-theme-on-surface), 0.82);
}

.pp-job-items {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-block-size: 320px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

.pp-job-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-block: 8px;
  padding-inline: 12px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}

.pp-job-item__name {
  font-size: 12px;
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pp-job-item__result {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.68);
  flex: 0 0 auto;
}

@media (max-width: 760px) {
  .package-proxy-page .sm-page__actions {
    flex-wrap: wrap;
    justify-content: flex-start;
  }

  .package-proxy-page .sm-page__actions > .v-btn {
    width: auto;
    flex: 1 1 140px;
  }
}

@media (max-width: 640px) {
  .pp-storage-bar {
    flex-direction: column;
    align-items: stretch;
  }

  .pp-storage-bar__meter {
    flex: 0 0 auto;
  }

  .pp-storage-bar__actions {
    justify-content: space-between;
  }

  .pp-policy-bar__submit {
    margin-inline-start: 0;
  }

  .pp-cache-search,
  .pp-inline-add__controls {
    flex-direction: column;
    align-items: stretch;
  }

  .pp-file-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .pp-file-row__meta {
    inline-size: 100%;
    justify-content: flex-end;
  }
}
</style>
