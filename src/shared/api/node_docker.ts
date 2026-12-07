import axios from "@/shared/api/http";
import type { DockerPayload, DockerOptions } from "@/types/docker"

function dockerAction(nodeUuid: string, resource: string, operation: string, payload: DockerPayload = {}, options: DockerOptions = {}) {
  const method = options.method || "post"
  const config = {params: options.params || {}}
  if (method.toLowerCase() === "get") {
    return axios.get(`/api/nodes/${nodeUuid}/docker/${resource}/${operation}`, {
      params: {...config.params, ...payload},
    })
  }
  return axios[method](`/api/nodes/${nodeUuid}/docker/${resource}/${operation}`, payload, config)
}

export default {
  dockerAction,
  listImages: (nodeUuid: string, payload: DockerPayload = {}) => dockerAction(nodeUuid, "image", "list", payload),
  pullImage: (nodeUuid: string, payload: DockerPayload) => dockerAction(nodeUuid, "image", "pull", payload),
  removeImage: (nodeUuid: string, payload: DockerPayload) => dockerAction(nodeUuid, "image", "remove", payload),
  listContainers: (nodeUuid: string, payload: DockerPayload = {}) => dockerAction(nodeUuid, "container", "list", payload),
  containerAction: (nodeUuid: string, operation: string, payload: DockerPayload) => dockerAction(nodeUuid, "container", operation, payload),
  listNetworks: (nodeUuid: string, payload: DockerPayload = {}) => dockerAction(nodeUuid, "network", "list", payload),
  networkAction: (nodeUuid: string, operation: string, payload: DockerPayload) => dockerAction(nodeUuid, "network", operation, payload),
  listVolumes: (nodeUuid: string, payload: DockerPayload = {}) => dockerAction(nodeUuid, "volume", "list", payload),
  volumeAction: (nodeUuid: string, operation: string, payload: DockerPayload) => dockerAction(nodeUuid, "volume", operation, payload),
  getConfig: (nodeUuid: string) => dockerAction(nodeUuid, "config", "get", {}),
  updateConfig: (nodeUuid: string, payload: DockerPayload) => dockerAction(nodeUuid, "config", "update", payload),
  listComposeProjects: (nodeUuid: string, payload: DockerPayload = {}) => dockerAction(nodeUuid, "compose", "list", payload),
  composeAction: (nodeUuid: string, operation: string, payload: DockerPayload = {}) => dockerAction(nodeUuid, "compose", operation, payload),
  dockerInfo: (nodeUuid: string) => dockerAction(nodeUuid, "system", "info", {}),
}
