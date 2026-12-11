<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import {
  acceptPluginAgreementsApi,
  getPluginDetailApi,
  listPackagesApi,
  installPackageApi,
  uninstallPackageApi
} from "@/shared/api/plugins";
import message from "@/scripts/utils/message";
import { showRequestError } from "@/scripts/utils/apiError";
import dialogs from "@/scripts/utils/dialogs";

export default defineComponent({
  name: "PackageManageDialog",
  props: {
    modelValue: { type: Boolean, default: false },
    pluginId: { type: String, default: null },
    pluginName: { type: String, default: '' },
  },
  emits: ['update:modelValue'],
  data() {
    return {
      loading: false,
      packages: [],
      pluginDetail: null,
      newPackage: '',
      installing: false,
      uninstalling: null,
      acceptingRisk: false,
      selectedRiskAgreementIds: [],
      riskAgreementError: '',
      packageInstallError: '',
    }
  },
  watch: {
    modelValue(val) {
      if (val && this.pluginId) {
        this.loadPackages()
      }
    }
  },
  methods: {
    async loadPackages() {
      this.loading = true
      try {
        const [packagesRes, detailRes] = await Promise.all([
          listPackagesApi(this.pluginId),
          getPluginDetailApi(this.pluginId)
        ])
        this.packages = packagesRes.data || []
        this.pluginDetail = detailRes.data || null
        this.selectedRiskAgreementIds = this.acceptedRiskAgreementIds()
        this.riskAgreementError = ''
        this.packageInstallError = ''
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.messages.packagesLoadFailed'))
      } finally {
        this.loading = false
      }
    },
    currentLocale() {
      const locale = this.$i18n?.locale
      if (locale && typeof locale === 'object' && 'value' in locale) return locale.value
      return locale || 'zh-CN'
    },
    localizeText(value) {
      if (!value) return ''
      if (typeof value === 'string') return value
      if (typeof value !== 'object') return String(value)
      const locale = this.currentLocale()
      return value[locale] || value['zh-CN'] || value.en || Object.values(value).find(Boolean) || ''
    },
    riskConfigItems(type) {
      const risk = this.pluginDetail?.risk_acceptance || {}
      const items = risk[type] || []
      if (Array.isArray(items)) return items
      return items && typeof items === 'object' ? [items] : []
    },
    packageRiskAgreementIds() {
      return this.riskConfigItems('pip_sources')
        .map(item => item.agreement || item.agreement_id)
        .filter(Boolean)
    },
    riskAgreements(type = 'pip_sources') {
      const ids = new Set(this.riskConfigItems(type)
        .map(item => item.agreement || item.agreement_id)
        .filter(Boolean))
      return (this.pluginDetail?.agreements || []).filter(item => ids.has(item.id))
    },
    acceptedRiskAgreementIds() {
      const accepted = this.pluginDetail?.accepted_agreements || {}
      return this.riskAgreements('pip_sources')
        .filter(item => accepted[item.id] === (item.version || '1'))
        .map(item => item.id)
    },
    missingPackageRiskAgreements() {
      const selected = new Set(this.selectedRiskAgreementIds)
      return this.riskAgreements('pip_sources').filter(item => item.required !== false && !selected.has(item.id))
    },
    hasAcceptedPackageRisk() {
      return this.riskAgreements('pip_sources').length > 0 && this.missingPackageRiskAgreements().length === 0
    },
    packageLooksRisky(value = this.newPackage) {
      const spec = String(value || '').trim()
      if (!spec) return false
      return /(^|\s)--(extra-index-url|find-links|index-url|trusted-host|process-dependency-links)(\s|=|$)/i.test(spec)
        || /(^|\s)(git|svn|hg|bzr)\+/i.test(spec)
        || /(^|\s)file:\/\//i.test(spec)
        || /(^|\s)(\/|\.\.?[\\/])/.test(spec)
    },
    setRiskAgreement(id, accepted) {
      const idx = this.selectedRiskAgreementIds.indexOf(id)
      if (accepted && idx < 0) this.selectedRiskAgreementIds.push(id)
      else if (!accepted && idx >= 0) this.selectedRiskAgreementIds.splice(idx, 1)
      this.riskAgreementError = ''
      this.packageInstallError = ''
    },
    async acceptPackageRiskAgreements() {
      if (this.missingPackageRiskAgreements().length > 0) {
        this.riskAgreementError = this.$t('plugin.package.riskRequiredMissing')
        return
      }
      this.acceptingRisk = true
      try {
        const ids = this.riskAgreements('pip_sources').map(item => item.id)
        await acceptPluginAgreementsApi(this.pluginId, ids)
        const detailRes = await getPluginDetailApi(this.pluginId)
        this.pluginDetail = detailRes.data || null
        this.selectedRiskAgreementIds = this.acceptedRiskAgreementIds()
        message.showSuccess(this, this.$t('plugin.package.riskAccepted'))
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.messages.agreementAcceptFailed'))
      } finally {
        this.acceptingRisk = false
      }
    },
    async installPackage() {
      this.packageInstallError = ''
      if (!this.newPackage.trim()) return
      if (this.packageLooksRisky() && !this.hasAcceptedPackageRisk()) {
        this.packageInstallError = this.$t('plugin.package.riskRequiredBeforeInstall')
        return
      }
      this.installing = true
      try {
        const res = await installPackageApi(this.pluginId, this.newPackage.trim())
        message.showApiSuccess(this, res, 'api.plugin.packageInstalled')
        this.newPackage = ''
        this.loadPackages()
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.messages.packageInstallFailed'))
      } finally {
        this.installing = false
      }
    },
    async uninstallPackage(pkg) {
      try {
        await dialogs.confirm(
          this.$t('plugin.messages.packageUninstallConfirmTitle'),
          this.$t('plugin.messages.packageUninstallConfirmText', {name: pkg.name}),
          'warning'
        )
        this.uninstalling = pkg.name
        const res = await uninstallPackageApi(this.pluginId, pkg.name)
        message.showApiSuccess(this, res, 'api.plugin.packageUninstalled')
        this.loadPackages()
      } catch (e) {
        showRequestError(message, this, e, this.$t('plugin.messages.packageUninstallFailed'))
      } finally {
        this.uninstalling = null
      }
    }
  }
})
</script>

<template>
  <v-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    max-width="600"
    scrollable
  >
    <v-card>
      <v-card-title class="d-flex align-center">
        <v-icon size="20" color="primary">mdi-package-variant</v-icon>
        <span>{{ $t('plugin.package.title', {name: pluginName}) }}</span>
        <v-spacer/>
        <v-btn icon variant="text" size="small" rounded="lg" :aria-label="$t('common.actions.close')" @click="$emit('update:modelValue', false)">
          <v-icon size="18">mdi-close</v-icon>
        </v-btn>
      </v-card-title>

      <v-card-text>
        <v-alert type="info" variant="tonal" density="compact" class="mb-4">
          {{ $t('plugin.package.description') }}
        </v-alert>

        <v-alert
          v-if="riskAgreements('pip_sources').length > 0"
          type="warning"
          variant="tonal"
          density="compact"
          class="mb-4"
        >
          {{ $t('plugin.package.riskySourcesDeclared') }}
        </v-alert>

        <v-list
          v-if="riskAgreements('pip_sources').length > 0"
          density="compact"
          class="sm-outlined-list mb-4"
        >
          <v-list-item
            v-for="agreement in riskAgreements('pip_sources')"
            :key="agreement.id"
          >
            <template v-slot:prepend>
              <v-checkbox-btn
                :model-value="selectedRiskAgreementIds.includes(agreement.id)"
                color="warning"
                @update:model-value="setRiskAgreement(agreement.id, $event)"
              />
            </template>
            <v-list-item-title class="d-flex align-center flex-wrap ga-2">
              <span>{{ localizeText(agreement.title) }}</span>
              <v-chip size="x-small" color="warning" variant="tonal">
                {{ agreement.type || 'risk' }}
              </v-chip>
              <v-chip size="x-small" variant="tonal">v{{ agreement.version || '1' }}</v-chip>
            </v-list-item-title>
            <v-list-item-subtitle class="agreement-content">
              <div v-if="localizeText(agreement.summary)" class="font-weight-medium">
                {{ localizeText(agreement.summary) }}
              </div>
              {{ localizeText(agreement.content) }}
            </v-list-item-subtitle>
          </v-list-item>
          <v-list-item v-if="riskAgreementError">
            <v-alert type="error" variant="tonal" density="compact" class="w-100">
              {{ riskAgreementError }}
            </v-alert>
          </v-list-item>
          <v-list-item>
            <v-btn
              color="warning"
              variant="tonal"
              :loading="acceptingRisk"
              :disabled="missingPackageRiskAgreements().length > 0"
              @click="acceptPackageRiskAgreements"
            >
              {{ $t('plugin.package.acceptRisk') }}
            </v-btn>
          </v-list-item>
        </v-list>

        <v-alert
          v-if="packageLooksRisky() && !hasAcceptedPackageRisk()"
          type="error"
          variant="tonal"
          density="compact"
          class="mb-4"
        >
          {{ $t('plugin.package.riskRequiredBeforeInstall') }}
        </v-alert>
        <v-alert
          v-if="packageInstallError"
          type="error"
          variant="tonal"
          density="compact"
          class="mb-4"
        >
          {{ packageInstallError }}
        </v-alert>

        <div class="d-flex align-center ga-2 mb-4">
          <v-text-field
            v-model="newPackage"
            :label="$t('plugin.fields.packageName')"
            density="comfortable"
            variant="outlined"
            hide-details
            @keyup.enter="installPackage"
            @update:model-value="packageInstallError = ''"
            :disabled="installing"
          />
          <v-btn
            color="primary"
            variant="tonal"
            @click="installPackage"
            :loading="installing"
            :disabled="!newPackage.trim() || (packageLooksRisky() && !hasAcceptedPackageRisk())"
          >
            {{ $t('plugin.actions.install') }}
          </v-btn>
        </div>

        <div v-if="loading" class="text-center py-4">
          <v-progress-circular indeterminate color="primary"/>
        </div>

        <div v-else-if="packages.length === 0" class="text-center py-4">
          <v-icon size="48" color="grey-lighten-1">mdi-package-variant-closed</v-icon>
          <div class="mt-2 text-grey">{{ $t('plugin.empty.noPackages') }}</div>
        </div>

        <v-list v-else density="compact" class="sm-outlined-list sm-outlined-list--compact">
          <v-list-item
            v-for="pkg in packages"
            :key="pkg.name"
          >
            <v-list-item-title>
              <span class="font-mono">{{ pkg.name }}</span>
              <span class="text-grey ml-2">{{ pkg.version }}</span>
            </v-list-item-title>
            <template v-slot:append>
              <v-btn
                size="x-small"
                color="error"
                variant="text"
                icon="mdi-delete-outline"
                :loading="uninstalling === pkg.name"
                @click="uninstallPackage(pkg)"
              />
            </template>
          </v-list-item>
        </v-list>
      </v-card-text>

      <v-card-actions>
        <v-spacer/>
        <v-btn variant="text" @click="$emit('update:modelValue', false)">
          {{ $t('common.actions.close') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.font-mono {
  font-family: monospace;
}

.agreement-content {
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  line-height: 1.5;
  -webkit-line-clamp: unset;
  -webkit-box-orient: initial;
  overflow: visible;
  text-overflow: clip;
}
</style>
