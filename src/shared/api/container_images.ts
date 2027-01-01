import axios from "@/shared/api/http";

type ApiPayload = Record<string, unknown>

function listImages(params: ApiPayload = {}) {
  return axios.get('/api/container-images/', { params })
}

function createImage(payload: ApiPayload) {
  return axios.post('/api/container-images/', payload)
}

function updateImage(imageId: string | number, payload: ApiPayload) {
  return axios.put(`/api/container-images/${imageId}`, payload)
}

function deleteImage(imageId: string | number) {
  return axios.delete(`/api/container-images/${imageId}`)
}

function getImageDetail(imageId: string | number, params: ApiPayload = {}) {
  return axios.get(`/api/container-images/${imageId}`, { params })
}

function createArtifact(imageId: string | number, payload: ApiPayload) {
  return axios.post(`/api/container-images/${imageId}/artifacts`, payload)
}

function completeArtifact(imageId: string | number, artifactId: string | number) {
  return axios.post(`/api/container-images/${imageId}/artifacts/${artifactId}/complete`)
}

function publishImage(imageId: string | number) {
  return axios.post(`/api/container-images/${imageId}/publish`)
}

function disableImage(imageId: string | number) {
  return axios.post(`/api/container-images/${imageId}/disable`)
}

function getRegistryInfo(params: ApiPayload = {}) {
  return axios.get('/api/container-images/registry-info', { params })
}

function issueS3Credentials(payload: ApiPayload) {
  return axios.post('/api/container-images/sts', payload)
}

function createImportTask(payload: ApiPayload) {
  return axios.post('/api/container-images/imports', payload)
}

function listImportTasks(params: ApiPayload = {}) {
  return axios.get('/api/container-images/imports', { params })
}

function getImportTask(taskId: string | number) {
  return axios.get(`/api/container-images/imports/${taskId}`)
}

function retryImportTask(taskId: string | number) {
  return axios.post(`/api/container-images/imports/${taskId}/retry`)
}

function createBuildTask(payload: ApiPayload) {
  return axios.post('/api/container-images/builds', payload)
}

function listBuildTasks(params: ApiPayload = {}) {
  return axios.get('/api/container-images/builds', { params })
}

function getBuildTask(taskId: string | number) {
  return axios.get(`/api/container-images/builds/${taskId}`)
}

function retryBuildTask(taskId: string | number) {
  return axios.post(`/api/container-images/builds/${taskId}/retry`)
}

function cancelBuildTask(taskId: string | number) {
  return axios.post(`/api/container-images/builds/${taskId}/cancel`)
}

function listBuildTargetNodes(params: ApiPayload = {}) {
  return axios.get('/api/container-images/build-targets/nodes', { params })
}

function listBuildTargetGroups(params: ApiPayload = {}) {
  return axios.get('/api/container-images/build-targets/groups', { params })
}

function listBuildContexts(params: ApiPayload = {}) {
  return axios.get('/api/container-images/build-contexts', { params })
}

function createBuildContext(payload: ApiPayload) {
  return axios.post('/api/container-images/build-contexts', payload)
}

function updateBuildContext(contextId: string | number, payload: ApiPayload) {
  return axios.put(`/api/container-images/build-contexts/${contextId}`, payload)
}

function deleteBuildContext(contextId: string | number) {
  return axios.delete(`/api/container-images/build-contexts/${contextId}`)
}

function listBuildContextVersions(contextId: string | number, params: ApiPayload = {}) {
  return axios.get(`/api/container-images/build-contexts/${contextId}/versions`, { params })
}

function getBuildContextVersion(contextId: string | number, versionId: string | number, params: ApiPayload = {}) {
  return axios.get(`/api/container-images/build-contexts/${contextId}/versions/${versionId}`, { params })
}

function prepareBuildContextDirectoryUpload(contextId: string | number, payload: ApiPayload) {
  return axios.post(`/api/container-images/build-contexts/${contextId}/upload-directory/prepare`, payload)
}

function commitBuildContextDirectoryUpload(contextId: string | number, payload: ApiPayload) {
  return axios.post(`/api/container-images/build-contexts/${contextId}/upload-directory/commit`, payload)
}

function commitBuildContextEditor(contextId: string | number, payload: ApiPayload) {
  return axios.post(`/api/container-images/build-contexts/${contextId}/editor`, payload)
}

function listBuildContextFiles(contextId: string | number, params: ApiPayload = {}) {
  return axios.get(`/api/container-images/build-contexts/${contextId}/files`, { params })
}

function readBuildContextFile(contextId: string | number, params: ApiPayload = {}) {
  return axios.get(`/api/container-images/build-contexts/${contextId}/file`, { params })
}

function commitBuildContextFiles(contextId: string | number, payload: ApiPayload) {
  return axios.post(`/api/container-images/build-contexts/${contextId}/files`, payload)
}

function syncPushedImage(payload: ApiPayload) {
  return axios.post('/api/container-images/sync-pushed', payload)
}

function createPushSession(payload: ApiPayload) {
  return axios.post('/api/container-images/push-sessions', payload)
}
function getPushSession(sessionId: string | number) {
  return axios.get(`/api/container-images/push-sessions/${sessionId}`)
}

function createPullSession(payload: ApiPayload) {
  return axios.post('/api/container-images/pull-sessions', payload)
}

function listPushSessions(params: ApiPayload = {}) {
  return axios.get('/api/container-images/push-sessions', { params })
}

function revokePushSession(sessionId: string | number) {
  return axios.post(`/api/container-images/push-sessions/${sessionId}/revoke`)
}

function triggerScan(imageId: string | number) {
  return axios.post(`/api/container-images/${imageId}/scan`)
}

function getScanResults(imageId: string | number) {
  return axios.get(`/api/container-images/${imageId}/scan-results`)
}

function toggleImmutable(imageId: string | number, payload: ApiPayload = {}) {
  return axios.patch(`/api/container-images/${imageId}/immutable`, payload)
}

function listRegistryAccounts(params: ApiPayload = {}) {
  return axios.get('/api/container-images/registry-accounts', { params })
}

function getRegistryAccount(accountId: number) {
  return axios.get(`/api/container-images/registry-accounts/${accountId}`)
}

function createRegistryAccount(payload: ApiPayload) {
  return axios.post('/api/container-images/registry-accounts', payload)
}

function updateRegistryAccount(accountId: number, payload: ApiPayload) {
  return axios.post(`/api/container-images/registry-accounts/${accountId}/update`, payload)
}

function deleteRegistryAccount(accountId: number) {
  return axios.post(`/api/container-images/registry-accounts/${accountId}/delete`)
}

function verifyRegistryAccount(accountId: number) {
  return axios.post(`/api/container-images/registry-accounts/${accountId}/verify`)
}

export default {
  listImages,
  createImage,
  updateImage,
  deleteImage,
  getImageDetail,
  createArtifact,
  completeArtifact,
  publishImage,
  disableImage,
  getRegistryInfo,
  issueS3Credentials,
  createImportTask,
  listImportTasks,
  getImportTask,
  retryImportTask,
  createBuildTask,
  listBuildTasks,
  getBuildTask,
  retryBuildTask,
  cancelBuildTask,
  listBuildTargetNodes,
  listBuildTargetGroups,
  listBuildContexts,
  createBuildContext,
  updateBuildContext,
  deleteBuildContext,
  listBuildContextVersions,
  getBuildContextVersion,
  prepareBuildContextDirectoryUpload,
  commitBuildContextDirectoryUpload,
  commitBuildContextEditor,
  listBuildContextFiles,
  readBuildContextFile,
  commitBuildContextFiles,
  syncPushedImage,
  createPushSession,
  getPushSession,
  createPullSession,
  listPushSessions,
  revokePushSession,
  triggerScan,
  getScanResults,
  toggleImmutable,
  listRegistryAccounts,
  getRegistryAccount,
  createRegistryAccount,
  updateRegistryAccount,
  deleteRegistryAccount,
  verifyRegistryAccount,
}
