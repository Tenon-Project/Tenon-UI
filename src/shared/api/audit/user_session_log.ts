import axios from "@/shared/api/http";
import type { AuditLogQueryParams } from "@/types/audit";
import { normalizeAuditQueryParams } from "./query";

export const getListApi = (params: AuditLogQueryParams) => {
  return axios.get('/api/audit/user-sessions', {params: normalizeAuditQueryParams(params)})
}
