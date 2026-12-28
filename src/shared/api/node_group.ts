import axios from "@/shared/api/http";
import type { GroupRule } from "@/types/node";

function get_node_group_list(search = "", page = 1) {
  return axios.get('/api/groups/', {
    params: {
      page: page,
      search: search
    }
  })
}

function getNodeGroupListApi(data: Record<string, unknown>, config: Record<string, unknown> = {}) {
  return axios.get('/api/groups/', { ...config, params: data })
}

function getWorkspaceOverview() {
  return axios.get('/api/groups/overview')
}

function get_group_info(gid: string | number) {
  return axios.get(`/api/groups/${gid}`)
}

function create_group(name: string, desc: string, leader_id: string | number, node_list: Array<string | number>, rule_list: GroupRule[]) {
  return axios.post("/api/groups/", {
    group_name: name,
    group_desc: desc,
    group_leader: leader_id,
    group_nodes: node_list,
    rules: rule_list
  })
}

function editGroup(group_id: string | number, name: string, desc: string, leader_id: string | number, node_list: Array<string | number>, rule_list: GroupRule[]) {
  return axios.put(`/api/groups/${group_id}`, {
    group_name: name,
    group_desc: desc,
    group_leader: leader_id,
    group_nodes: node_list,
    rules: rule_list
  })
}

function delete_group(group_id: string | number, twoFactorCode: string | null = null) {
  return axios.delete(`/api/groups/${group_id}`, {
    data: {
      code: twoFactorCode
    }
  })
}

function getGroupRule(groupId: string | number) {
  return axios.get(`/api/groups/${groupId}/rule`)
}

function setGroupRule(groupId: string | number, data: Record<string, unknown>) {
  return axios.put(`/api/groups/${groupId}/rule`, data)
}

function previewGroupRule(groupId: string | number, expression: Record<string, unknown>) {
  return axios.post(`/api/groups/${groupId}/rule/preview`, { expression })
}

function resolveGroupRule(groupId: string | number) {
  return axios.post(`/api/groups/${groupId}/rule/resolve`, {})
}

function getGroupTags(groupId: string | number) {
  return axios.get(`/api/groups/${groupId}/tags`)
}

function getResolvedNodes(groupId: string | number) {
  return axios.get(`/api/groups/${groupId}/resolved-nodes`)
}

export default {
  get_node_group_list,
  get_group_info,
  create_group,
  delete_group,
  editGroup,
  getNodeGroupListApi,
  getWorkspaceOverview,
  getGroupRule,
  setGroupRule,
  previewGroupRule,
  resolveGroupRule,
  getGroupTags,
  getResolvedNodes
}
