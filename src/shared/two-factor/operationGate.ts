import dialogs from '@/scripts/utils/dialogs'
import pinia from '@/plugins/pinia'
import { useUserStore } from '@/store/userInfo'
import { useWebsiteSettingStore } from '@/store/webSiteSetting'

/**
 * 判断当前会话执行高风险操作是否需要二次验证。
 *
 * 用户未绑定二次验证、且站点未强制绑定时，后端按免验处理（`strict=False`），
 * 前端不应再要求输入验证码。
 *
 * @returns 是否需要收集验证码。
 */
export function requiresOperationTwoFactor(): boolean {
  const userStore = useUserStore(pinia)
  const siteStore = useWebsiteSettingStore(pinia)
  return Boolean(userStore.enable2FA || siteStore.serverConfig?.forceTwoFactorBind)
}

/**
 * 按需收集高风险操作的二次验证码。
 *
 * @returns 未绑定时返回空串（后端免验）；用户取消弹窗时返回 null。
 */
export async function collectOperationTwoFactorCode(): Promise<string | null> {
  if (!requiresOperationTwoFactor()) return ''
  try {
    return await dialogs.showVerifyTwoFactorDialog()
  } catch {
    return null
  }
}
