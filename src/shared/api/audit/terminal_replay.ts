/**
 * 终端录像回放 + AI 审计 API。
 *
 * 对应后端 /api/audit/terminal-records/<session_uuid>/* 端点。
 */
import http from "@/shared/api/http";
import { apiAuditPath } from "@/shared/api/paths";

export interface TerminalCommand {
  id: string;
  command: string;
  timestamp: string;
  elapsed_seconds: number;
  danger_level: number;
  risk_categories: string[];
  status: string;
  sequence: number;
}

export interface TerminalAnalysisResult {
  analysis_result: any | null;
  analysis_status: "pending" | "analyzing" | "completed" | "failed";
  analyzed_at: string | null;
}

export interface AskResult {
  answer: string;
  question: string;
  error?: string;
}

const terminalRecordPath = (path = '') => apiAuditPath(`/terminal-records${path.startsWith('/') ? path : path ? `/${path}` : ''}`);

/**
 * 获取 asciinema v2 cast 文件内容。
 */
export function getCast(node_uuid: string, session_uuid: string): Promise<{ cast: string; session_uuid: string }> {
  return http.get(terminalRecordPath(`/${session_uuid}/cast`), {
    params: { node_uuid },
  }).then((res: any) => res.data);
}

/**
 * 获取会话命令时间轴。
 */
export function getCommands(node_uuid: string, session_uuid: string): Promise<{
  items: TerminalCommand[];
  command_count: number;
  high_risk_command_count: number;
  duration_seconds: number | null;
}> {
  return http.get(terminalRecordPath(`/${session_uuid}/commands`), {
    params: { node_uuid },
  }).then((res: any) => res.data);
}

/**
 * 获取 AI 审计分析结果。
 */
export function getAnalysis(node_uuid: string, session_uuid: string): Promise<TerminalAnalysisResult> {
  return http.get(terminalRecordPath(`/${session_uuid}/analysis`), {
    params: { node_uuid },
  }).then((res: any) => res.data);
}

/**
 * 手动触发 AI 审计分析。
 */
export function triggerAnalysis(node_uuid: string, session_uuid: string): Promise<{ message: string; session_uuid: string }> {
  return http.post(terminalRecordPath(`/${session_uuid}/analyze`), null, {
    params: { node_uuid },
  }).then((res: any) => res.data);
}

/**
 * 管理员追问终端会话。
 */
export function askQuestion(node_uuid: string, session_uuid: string, question: string): Promise<AskResult> {
  return http.post(terminalRecordPath(`/${session_uuid}/ask`), {
    question,
  }, {
    params: { node_uuid },
  }).then((res: any) => res.data);
}

export default {
  getCast,
  getCommands,
  getAnalysis,
  triggerAnalysis,
  askQuestion,
};
