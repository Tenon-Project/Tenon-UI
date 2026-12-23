import { readonly, ref, shallowRef } from 'vue'
import message from '@/scripts/utils/message'
import {
  createRuntimeHostApi,
  createRuntimePoolApi,
  issueRuntimeEnrollmentApi,
  listRuntimeHostsApi,
  listRuntimePlacementTargetsApi,
  listRuntimeReadyImagesApi,
  listRuntimePoolsApi,
  revokeRuntimeHostApi,
  setRuntimeHostDrainApi,
  setRuntimePoolDrainApi,
  updateRuntimeHostApi,
  updateRuntimePoolApi,
  type RuntimeEnrollmentDocument,
  type RuntimeHost,
  type RuntimeHostWrite,
  type RuntimePlacementTargets,
  type RuntimeReadyImage,
  type RuntimePool,
  type RuntimePoolWrite,
} from '@/shared/api/workspace_runtime'

function apiMessage(error: any): string {
  return error?.response?.data?.detail || error?.response?.data?.message || error?.message || 'Request failed'
}

export function useWorkspaceRuntimeInventory() {
  const hosts = ref<RuntimeHost[]>([])
  const pools = ref<RuntimePool[]>([])
  const targets = ref<RuntimePlacementTargets>({ nodes: [], node_groups: [] })
  const readyImages = ref<RuntimeReadyImage[]>([])
  const loading = shallowRef(false)
  const submitting = shallowRef(false)
  const errorMessage = shallowRef('')

  async function refresh() {
    loading.value = true
    errorMessage.value = ''
    try {
      const [hostResponse, poolResponse, targetResponse, imageResponse] = await Promise.all([
        listRuntimeHostsApi(),
        listRuntimePoolsApi(),
        listRuntimePlacementTargetsApi(),
        listRuntimeReadyImagesApi(),
      ])
      hosts.value = hostResponse.data || []
      pools.value = poolResponse.data || []
      targets.value = targetResponse.data || { nodes: [], node_groups: [] }
      readyImages.value = imageResponse.data || []
    } catch (error) {
      errorMessage.value = apiMessage(error)
      message.showError(null, errorMessage.value)
    } finally {
      loading.value = false
    }
  }

  async function mutate(action: () => Promise<unknown>) {
    submitting.value = true
    errorMessage.value = ''
    try {
      await action()
      await refresh()
      message.showSuccess(null, { key: 'workspaceRuntime.messages.saved' })
    } catch (error) {
      errorMessage.value = apiMessage(error)
      message.showError(null, errorMessage.value)
      throw error
    } finally {
      submitting.value = false
    }
  }

  const saveHost = (payload: RuntimeHostWrite, hostId?: string) => mutate(() => hostId ? updateRuntimeHostApi(hostId, payload) : createRuntimeHostApi(payload))
  const savePool = (payload: RuntimePoolWrite, poolId?: string) => mutate(() => poolId ? updateRuntimePoolApi(poolId, payload) : createRuntimePoolApi(payload))
  const setHostDrain = (host: RuntimeHost) => mutate(() => setRuntimeHostDrainApi(host.id, !host.draining, host.draining ? '' : 'Administrator requested maintenance drain'))
  const setPoolDrain = (pool: RuntimePool) => mutate(() => setRuntimePoolDrainApi(pool.id, !pool.draining, pool.draining ? '' : 'Administrator requested maintenance drain'))
  const revokeHost = (host: RuntimeHost) => mutate(() => revokeRuntimeHostApi(host.id, 'Runtime Host revoked by administrator'))

  async function issueEnrollment(host: RuntimeHost): Promise<RuntimeEnrollmentDocument> {
    submitting.value = true
    try {
      const response = await issueRuntimeEnrollmentApi(host.id)
      return response.data
    } finally {
      submitting.value = false
    }
  }

  return {
    hosts: readonly(hosts), pools: readonly(pools), targets: readonly(targets), readyImages: readonly(readyImages),
    loading: readonly(loading), submitting: readonly(submitting), errorMessage: readonly(errorMessage),
    refresh, saveHost, savePool, setHostDrain, setPoolDrain, revokeHost, issueEnrollment,
  }
}
