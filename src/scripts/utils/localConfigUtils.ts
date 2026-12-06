type StorageRecord = Record<string, unknown>

export interface CachedUserInfo extends StorageRecord {
  email?: string
  enable2FA?: boolean
}

export interface CachedWebConfig extends StorageRecord {
  serverConfig: StorageRecord & {
    forceTwoFactorBind?: boolean
  }
}

function loadObject(key: string, fallback: StorageRecord): StorageRecord {
  const value = localStorage.getItem(key)
  if (!value) return fallback

  try {
    const parsed: unknown = JSON.parse(value)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // 已损坏的浏览器缓存不应中断安全流程；移除它以便后续由 store/API 重建。
  }

  localStorage.removeItem(key)
  return fallback
}

function load_userinfo(): CachedUserInfo {
  return loadObject('UserInfo', {}) as CachedUserInfo
}

function load_web_config(): CachedWebConfig {
  const config = loadObject('WebsiteSetting', { serverConfig: {} })
  const serverConfig = config.serverConfig
  return {
    ...config,
    serverConfig: serverConfig && typeof serverConfig === 'object' && !Array.isArray(serverConfig)
      ? serverConfig as StorageRecord
      : {},
  }
}

export default {
  load_userinfo,
  load_web_config,
}
