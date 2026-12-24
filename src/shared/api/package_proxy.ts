/** pip 中央代理管理 API 客户端（源组/镜像/规则/直链/预热/用量）。 */
import axios from "@/shared/api/http";

type ApiPayload = Record<string, unknown>

function listGroups(params: ApiPayload = {}) {
  return axios.get('/api/package-proxy/groups', { params })
}

function createGroup(payload: ApiPayload) {
  return axios.post('/api/package-proxy/groups', payload)
}

function getGroupDetail(groupId: string) {
  return axios.get(`/api/package-proxy/groups/${groupId}`)
}

function updateGroup(groupId: string, payload: ApiPayload) {
  return axios.put(`/api/package-proxy/groups/${groupId}`, payload)
}

function deleteGroup(groupId: string) {
  return axios.delete(`/api/package-proxy/groups/${groupId}`)
}

function listMirrors(groupId: string, params: ApiPayload = {}) {
  return axios.get(`/api/package-proxy/groups/${groupId}/mirrors`, { params })
}

function createMirror(groupId: string, payload: ApiPayload) {
  return axios.post(`/api/package-proxy/groups/${groupId}/mirrors`, payload)
}

function rotateMirror(groupId: string, payload: ApiPayload) {
  return axios.put(`/api/package-proxy/groups/${groupId}/mirrors`, payload)
}

function listRules(params: ApiPayload = {}) {
  return axios.get('/api/package-proxy/rules', { params })
}

function createRule(payload: ApiPayload) {
  return axios.post('/api/package-proxy/rules', payload)
}

function listOrigins(params: ApiPayload = {}) {
  return axios.get('/api/package-proxy/origins', { params })
}

function createOrigin(payload: ApiPayload) {
  return axios.post('/api/package-proxy/origins', payload)
}

function getPolicy() {
  return axios.get('/api/package-proxy/policy')
}

function updatePolicy(payload: ApiPayload) {
  return axios.put('/api/package-proxy/policy', payload)
}

function createPreheat(payload: ApiPayload) {
  return axios.post('/api/package-proxy/preheats', payload)
}

function listPreheats(params: ApiPayload = {}, signal?: AbortSignal) {
  return axios.get('/api/package-proxy/preheats', { params, signal })
}

function getPreheatDetail(jobId: string, signal?: AbortSignal) {
  return axios.get(`/api/package-proxy/preheats/${jobId}`, { signal })
}

function preheatAction(jobId: string, action: 'cancel' | 'retry') {
  return axios.post(`/api/package-proxy/preheats/${jobId}`, { action })
}

function lockArtifact(artifactId: string) {
  return axios.post(`/api/package-proxy/artifacts/${artifactId}/locks`, { holder_kind: 'admin' })
}

function unlockArtifact(artifactId: string) {
  return axios.delete(`/api/package-proxy/artifacts/${artifactId}/locks`)
}

function triggerCleanup(payload: ApiPayload, token?: string) {
  return axios.post('/api/package-proxy/cleanup', payload, { headers: token ? { 'X-Guard-Receipt': token } : {} })
}

function cleanupResult(ticket: string, signal: AbortSignal) {
  return axios.get('/api/package-proxy/cleanup', { params: { ticket }, signal })
}

function getUsage(signal?: AbortSignal) {
  return axios.get('/api/package-proxy/usage', { signal })
}

const packageProxyApi = {
  match: (name: string) => axios.post('/api/package-proxy/match', { package: name }),
  artifacts: (q: string, page: number, pageSize = 20, signal?: AbortSignal) =>
    axios.get('/api/package-proxy/artifacts', { params: { q, page, page_size: pageSize }, signal }),
  listGroups,
  createGroup,
  getGroupDetail,
  updateGroup,
  deleteGroup,
  listMirrors,
  createMirror,
  rotateMirror,
  listRules,
  createRule,
  listOrigins,
  createOrigin,
  getPolicy,
  updatePolicy,
  createPreheat,
  listPreheats,
  getPreheatDetail,
  preheatAction,
  lockArtifact,
  unlockArtifact,
  triggerCleanup,
  cleanupResult,
  getUsage,
}

export default packageProxyApi
