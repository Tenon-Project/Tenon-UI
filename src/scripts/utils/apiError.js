export function getApiErrorMessage(error, fallback = '操作失败') {
  const data = error?.response?.data
  const detail = data?.data?.error || data?.error

  if (data?.msg) {
    return data.msg
  }

  if (detail && typeof detail === 'object') {
    const errorType = detail.error_type || detail.type
    const errorMessage = detail.message || detail.msg
    if (errorType && errorMessage) {
      return `${errorType}: ${errorMessage}`
    }
    if (errorMessage) {
      return errorMessage
    }
  }

  if (typeof data?.detail === 'string' && data.detail) {
    return data.detail
  }

  if (error?.message === 'Network Error') {
    return `${fallback}: 网络请求失败`
  }

  if (error?.response && error?.message) {
    return `${fallback}: ${error.message}`
  }

  return fallback
}

export function showRequestError(notice, vm, error, fallback = '操作失败', closeDelay = 6000) {
  if (!error?.response && error?.message !== 'Network Error') {
    return
  }

  const status = error?.response?.status
  if (status === 403 || status === 405) {
    return
  }

  notice.showError(vm, getApiErrorMessage(error, fallback), closeDelay)
}
