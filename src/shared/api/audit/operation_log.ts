import axios from "@/shared/api/http";
import type { AuditLogQueryParams } from "@/types/audit";
import { normalizeAuditQueryParams } from "./query";

function load_operation_log(page: number, pageSize: number, params: AuditLogQueryParams) {
  return axios.get("/api/audit/operations", {
    params: {
      page: page,
      pageSize,
      ...normalizeAuditQueryParams(params)
    }
  })
}

function exportAuditCsv(params: AuditLogQueryParams = {}) {
  return axios.get("/api/audit/export/", {
    params: {
      format: 'csv',
      ...normalizeAuditQueryParams(params),
    },
    responseType: 'blob',
  })
}

function loadAuditRegistry() {
  return axios.get("/api/audit/registry")
}

export default {load_operation_log, exportAuditCsv, loadAuditRegistry}
