import axios from "@/shared/api/http";
import type { AuditLogQueryParams } from "@/types/audit";
import { normalizeAuditQueryParams } from "./query";

function load_system_log(page: number, pageSize: number, params: AuditLogQueryParams) {
  return axios.get("/api/audit/system", {
    params: {
      page: page,
      pageSize,
      ...normalizeAuditQueryParams(params)
    }
  })
}

export default {load_system_log}
