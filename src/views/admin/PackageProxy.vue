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
            <div class="pp-empty__icon">
              <v-icon icon="mdi-package-variant-closed" size="28" />
            </div>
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

              <div class="pp-group-card__meta">
                <div class="pp-group-stat">
                  <v-icon icon="mdi-server-network" size="16" class="pp-group-stat__icon" />
                  <div class="pp-group-stat__content">
                    <span class="pp-group-stat__primary">
                      {{ $t('packageProxy.groups.mirrorCount', { count: group.mirror_count }) }}
                    </span>
                  </div>
                </div>

                <div class="pp-group-stat">
                  <v-icon icon="mdi-link-variant" size="16" class="pp-group-stat__icon" />
                  <div class="pp-group-stat__content">
                    <span class="pp-group-stat__primary">
                      {{ $t('packageProxy.groups.indexHostCount', { count: group.index_hosts.length }) }}
                    </span>
                    <span
                      v-if="group.index_hosts.length"
                      class="pp-group-stat__host"
                      :title="group.index_hosts.join('\n')"
                    >
                      {{ group.index_hosts[0] }}
                    </span>
                  </div>
                </div>

                <div class="pp-group-stat">
                  <v-icon icon="mdi-cloud-download-outline" size="16" class="pp-group-stat__icon" />
                  <div class="pp-group-stat__content">
                    <span class="pp-group-stat__primary">
                      {{ $t('packageProxy.groups.fileHostCount', { count: group.file_hosts.length }) }}
                    </span>
                    <span
                      v-if="group.file_hosts.length"
                      class="pp-group-stat__host"
                      :title="group.file_hosts.join('\n')"
                    >
                      {{ group.file_hosts[0] }}
                    </span>
                  </div>
                </div>
              </div>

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
                @keyup.enter="loadFiles(1)"
              />
              <v-btn
                variant="tonal"
                size="small"
                prepend-icon="mdi-magnify"
                :loading="filesLoading"
                @click="loadFiles(1)"
              >
                {{ $t('packageProxy.search') }}
              </v-btn>
            </div>

            <v-progress-linear v-if="filesLoading" indeterminate color="primary" height="2" class="mb-3" />

            <div v-if="!filesLoading && files.length === 0" class="pp-empty pp-empty--compact">
              <div class="pp-empty__icon">
                <v-icon icon="mdi-folder-open-outline" size="24" />
              </div>
              <p class="pp-empty__text">{{ $t('packageProxy.cacheSection.empty') }}</p>
            </div>

            <div v-else-if="files.length > 0" class="pp-file-list">
              <div v-for="file in files" :key="file.id" class="pp-file-row">
                <div class="pp-file-row__main">
                  <v-icon icon="mdi-package-variant" size="18" class="pp-file-row__icon" />
                  <code class="pp-file-row__name" :title="file.filename">{{ file.filename }}</code>
                </div>
                <div class="pp-file-row__meta">
                  <v-chip v-if="file.locked" size="x-small" color="warning" variant="tonal" prepend-icon="mdi-lock">
                    {{ $t('packageProxy.cacheSection.lockedChip') }}
                  </v-chip>
                  <span class="pp-file-row__size">{{ formatBytes(file.size) }}</span>
                  <v-btn
                    v-if="canLock"
                    :icon="file.locked ? 'mdi-lock' : 'mdi-lock-open-outline'"
                    :color="file.locked ? 'warning' : undefined"
                    :aria-label="t(file.locked ? 'packageProxy.unlock' : 'packageProxy.lock')"
                    size="small"
                    variant="text"
                    :disabled="saving"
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
                :disabled="files.length < 20 || filesLoading"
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
              @click="preheatDialog = true"
            >
              {{ $t('packageProxy.preheats.create') }}
            </v-btn>
          </header>

          <div v-if="preheats.length === 0" class="pp-empty">
            <div class="pp-empty__icon">
              <v-icon icon="mdi-fire-off" size="26" />
            </div>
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
              <template #item.status="{ item }">
                <v-chip size="small" variant="tonal" :color="preheatStatusColor(item.status)">
                  {{ $t(`packageProxy.preheats.status.${item.status}`) }}
                </v-chip>
              </template>
              <template #item.created_at="{ item }">
                <span class="pp-tabular">{{ displayDateTime(item.created_at) }}</span>
              </template>
              <template #item.actions="{ item }">
                <div class="pp-row-actions">
                  <v-btn variant="tonal" size="x-small" @click="showJob(item.job_id)">
                    {{ t('packageProxy.details') }}
                  </v-btn>
                  <v-btn
                    v-if="canPreheat && ['failed', 'partial'].includes(item.status)"
                    variant="text"
                    size="x-small"
                    color="primary"
                    @click="retry(item.job_id)"
                  >
                    {{ t('packageProxy.retry') }}
                  </v-btn>
                  <v-btn
                    v-if="canPreheat && !isTerminal(item.status)"
                    size="x-small"
                    variant="text"
                    color="error"
                    @click="cancelPreheat(item.job_id)"
                  >
                    {{ $t('common.actions.cancel') }}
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
                :disabled="!!editingGroup"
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
              v-model="groupFormModel.index"
              rows="2"
              density="compact"
              variant="outlined"
              :label="t('packageProxy.indexHosts')"
              placeholder="https://pypi.org"
            />
            <v-textarea
              v-model="groupFormModel.files"
              rows="2"
              density="compact"
              variant="outlined"
              :label="t('packageProxy.fileHosts')"
              placeholder="https://files.pythonhosted.org"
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
    <v-dialog v-model="jobVisible" max-width="640">
      <v-card class="pp-dialog-card">
        <v-card-title class="pp-dialog-header">
          <div class="pp-dialog-header__title">
            <v-icon icon="mdi-fire" size="20" color="primary" />
            <span>{{ t('packageProxy.details') }}</span>
            <v-chip v-if="job" size="small" variant="tonal" :color="preheatStatusColor(job.status)">
              {{ t(`packageProxy.preheats.status.${job.status}`) }}
            </v-chip>
          </div>
          <v-btn icon="mdi-close" variant="text" size="small" @click="jobVisible = false" />
        </v-card-title>
        <v-divider />
        <v-card-text class="pp-dialog-body">
          <v-progress-linear v-if="job && !isTerminal(job.status)" indeterminate color="primary" rounded="pill" class="mb-3" />
          <v-alert v-if="job?.failure_reason" type="error" variant="tonal" density="compact" class="mb-3">
            {{ job.failure_reason }}
          </v-alert>
          <div v-if="job?.items?.length" class="pp-job-items">
            <div v-for="row in job.items" :key="row.filename" class="pp-job-item">
              <code class="pp-job-item__name">{{ row.filename }}</code>
              <span class="pp-job-item__result">{{ row.failure_reason || row.result }}</span>
            </div>
          </div>
          <div v-else class="pp-empty pp-empty--compact">
            <p class="pp-empty__text">{{ $t('packageProxy.preheats.itemsEmpty') }}</p>
          </div>
        </v-card-text>
        <v-divider />
        <v-card-actions class="pp-dialog-actions">
          <v-spacer />
          <v-btn variant="text" @click="jobVisible = false">
            {{ t('common.actions.close') }}
          </v-btn>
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
            <v-text-field
              v-model="preheatForm.idempotency_key"
              density="compact"
              variant="outlined"
              :label="$t('packageProxy.preheats.fields.idempotencyKey')"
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
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { PollingClient } from '@/shared/polling'
import GuardConfirmDialog from '@/features/guard-cards/surfaces/GuardConfirmDialog.vue'
import { useGuard } from '@/views/guard/composables/useGuard'
import { useI18n } from 'vue-i18n'
import packageProxyApi from '@/shared/api/package_proxy'
import { hasPermission } from '@/shared/session/user'
import { displayBrowserDateTime } from '@/shared/time/datetime'
import { showRequestError } from '@/scripts/utils/apiError'
import message from '@/scripts/utils/message'

interface SourceGroupRow {
  group_id: string
  name: string
  enabled: boolean
  is_default: boolean
  policy_revision: number
  index_hosts: string[]
  file_hosts: string[]
  mirror_count: number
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
  created_at: string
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
  { title: t('packageProxy.preheats.fields.idempotencyKey'), key: 'requested_by' },
  { title: t('packageProxy.preheats.fields.status'), key: 'status' },
  { title: t('packageProxy.preheats.fields.createdAt'), key: 'created_at' },
  { title: t('common.fields.actions'), key: 'actions', sortable: false },
])

const groupDialog = ref(false)
const editingGroup = ref<SourceGroupRow | null>(null)
const groupFormModel = reactive({ group_id: '', name: '', index: '', files: '', enabled: true, is_default: false })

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
  if (status === 'succeeded') return 'success'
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
  groupFormModel.index = group?.index_hosts.join('\n') ?? ''
  groupFormModel.files = group?.file_hosts.join('\n') ?? ''
  groupFormModel.name = group?.name ?? ''
  groupFormModel.enabled = group?.enabled ?? true
  groupFormModel.is_default = group?.is_default ?? false
  groupDialog.value = true
}

async function submitGroup(): Promise<void> {
  saving.value = true
  try {
    if (editingGroup.value) {
      await packageProxyApi.updateGroup(editingGroup.value.group_id, {
        expected_revision: editingGroup.value.policy_revision,
        index_hosts: groupFormModel.index.trim().split(/\s+/).filter(Boolean),
        file_hosts: groupFormModel.files.trim().split(/\s+/).filter(Boolean),
        name: groupFormModel.name,
        enabled: groupFormModel.enabled,
        is_default: groupFormModel.is_default,
      })
    } else {
      await packageProxyApi.createGroup({
        group_id: groupFormModel.group_id,
        index_hosts: groupFormModel.index.trim().split(/\s+/).filter(Boolean),
        file_hosts: groupFormModel.files.trim().split(/\s+/).filter(Boolean),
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
    message.showSuccess(null, t('packageProxy.preheats.created'))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    saving.value = false
  }
}

async function cancelPreheat(jobId: string): Promise<void> {
  try {
    await packageProxyApi.preheatAction(jobId, 'cancel')
    message.showSuccess(null, t('packageProxy.preheats.cancelRequested'))
    await loadPage()
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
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

interface CacheFile { id: string; filename: string; size: number; locked: boolean }
interface JobDetail { job_id: string; status: string; failure_reason: string; items: { filename: string; result: string; failure_reason: string }[] }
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
const query = ref('')
const job = ref<JobDetail>()
const jobVisible = ref(false)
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
  return action(async () => {
    job.value = (await packageProxyApi.getPreheatDetail(id)).data
    jobVisible.value = true
  })
}
function retry(id: string) {
  return action(async () => { await packageProxyApi.preheatAction(id, 'retry'); await loadPage() })
}
async function fetchFiles(page: number) {
  files.value = (await packageProxyApi.artifacts(query.value || '', page)).data
  filePage.value = page
}
async function loadFiles(page: number) {
  if (filesLoading.value) return
  filesLoading.value = true
  try {
    await fetchFiles(page)
  } catch (error) {
    showRequestError(message, null, error, t('common.feedback.operationFailed'))
  } finally {
    filesLoading.value = false
  }
}
function handleClearQuery() {
  query.value = ''
  void loadFiles(1)
}
function toggleCachePanel() {
  cacheOpen.value = !cacheOpen.value
  if (!cacheOpen.value) return
  capacity.value = (usage.value?.max_cache_bytes ?? 0) / 1073741824
  autoClean.value = usage.value?.lru_eviction_enabled ?? true
  void loadFiles(1)
}
function toggleLock(file: CacheFile) {
  return action(async () => {
    if (file.locked) await packageProxyApi.unlockArtifact(file.id)
    else await packageProxyApi.lockArtifact(file.id)
    await fetchFiles(filePage.value)
    usage.value = (await packageProxyApi.getUsage()).data
  })
}
function savePolicy() {
  return action(async () => {
    await packageProxyApi.updatePolicy({ max_cache_bytes: Math.round(capacity.value * 1073741824), lru_eviction_enabled: autoClean.value })
    usage.value = (await packageProxyApi.getUsage()).data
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
  if (cacheOpen.value) await loadFiles(filePage.value)
}, { interval: 3000, enabled: () => !!cleanupTicket.value && !document.hidden && canCleanup.value && !saving.value })
const updates = new PollingClient(async signal => {
  const current = jobVisible.value ? job.value : undefined
  const rows = preheats.value
  const [list, info] = await Promise.all([
    packageProxyApi.listPreheats({}, signal),
    current && !isTerminal(current.status) ? packageProxyApi.getPreheatDetail(current.job_id, signal) : undefined,
  ])
  if (signal.aborted || !canRead.value || rows !== preheats.value || loading.value || saving.value) return
  preheats.value = list.data
  if (info && jobVisible.value && job.value === current) job.value = info.data
}, {
  interval: 5000,
  enabled: () => !document.hidden && canRead.value && !loading.value && !saving.value &&
    (preheats.value.some(row => !isTerminal(row.status)) ||
      Boolean(jobVisible.value && job.value && !isTerminal(job.value.status))),
})
onMounted(() => { void loadPage(); updates.start(); cleanupUpdates.start() })
onUnmounted(() => { updates.stop(); cleanupUpdates.stop(); cancelConfirm(); closeRotation() })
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
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding-block: 4px 16px;
  padding-inline: 18px;
}

@container group-card (inline-size > 540px) {
  .pp-group-card__meta {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
  }
}

.pp-group-stat {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding-block: 8px;
  padding-inline: 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-surface), 0.65);
  border: 1px solid rgba(var(--v-border-color), var(--sm-card-border-opacity, 0.08));
  min-inline-size: 0;
}

.pp-group-stat__icon {
  color: rgba(var(--v-theme-on-surface), 0.56);
  margin-block-start: 2px;
  flex: 0 0 auto;
}

.pp-group-stat__content {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-inline-size: 0;
}

.pp-group-stat__primary {
  font-size: 13px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.pp-group-stat__host {
  font-size: 12px;
  color: rgba(var(--v-theme-on-surface), 0.58);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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

.pp-empty__icon {
  display: grid;
  place-items: center;
  inline-size: 48px;
  block-size: 48px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.05);
  color: rgba(var(--v-theme-on-surface), 0.48);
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
