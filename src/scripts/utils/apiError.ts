import { i18n } from '@/i18n'
import { getApiMessage } from '@/scripts/utils/apiMessage'

function t(key: string, params: Record<string, any> = {}): string {
  return i18n.global.t(key, params)
}

export function getApiErrorMessage(error: any, fallback = t('common.feedback.operationFailed')): string {
  const data = error?.response?.data

  if (data?.status === 4 && data?.data?.missing_or_disabled_dependencies) {
    return getApiMessage(data, 'api.plugin.dependencyMissing')
  }

  if (data?.message || data?.msg || data?.msgKey || data?.messageKey || data?.code) {
    return getApiMessage(data, fallback)
  }

  if (error?.message === 'Network Error') {
    return `${fallback}: ${t('common.feedback.networkFailed')}`
  }

  return fallback
}

export function showRequestError(notice: any, vm: any, error: any, fallback = t('common.feedback.operationFailed'), closeDelay = 6000): void {
  if (!error?.response && error?.message !== 'Network Error') {
    return
  }

  const status = error?.response?.status
  if (status === 403 || status === 405) {
    return
  }

  notice.showError(vm, getApiErrorMessage(error, fallback), closeDelay)
}
