import { ref, computed } from 'vue'
import httpClient from '../api/http'
import { tokenStorage } from './tokenStorage'

interface UserInfo {
  id: number
  userName: string
  realName: string
  email: string
  permissions: string[]
  enable2FA: boolean
  group?: string | null
  roleId?: number | string | null
  roleIds?: Array<number | string>
  roleName?: string | null
}

const currentUser = ref<UserInfo | null>(null)
const isLoggedIn = computed(() => !!currentUser.value)

export function useSession() {
  async function fetchUserInfo() {
    try {
      const { data } = await httpClient.get('/api/users/me')
      currentUser.value = data?.data || null
    } catch {
      currentUser.value = null
    }
  }

  function clearSession() {
    currentUser.value = null
    tokenStorage.clear()
  }

  return { currentUser, isLoggedIn, fetchUserInfo, clearSession }
}
