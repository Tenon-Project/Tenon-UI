/** 根据明确的上游错误类别选择简短提示，原始文本留在折叠详情中。 */
export function replyErrorKey(message: string): string {
  if (/malformed_json|tools\.[\d]+\.function\.parameters|JSON Schema of type object/i.test(message)) return 'replyToolSchemaError'
  if (/(?:status_code|status|HTTP)[\s:="']+(?:401|403)\b|invalid_api_key|authentication_error/i.test(message)) return 'replyAuthenticationError'
  if (/(?:status_code|status|HTTP)[\s:="']+429\b|rate_limit|too many requests/i.test(message)) return 'replyRateLimitError'
  if (/(?:status_code|status|HTTP)[\s:="']+5\d\d\b|service_unavailable|overloaded/i.test(message)) return 'replyUnavailableError'
  if (/timeout|timed out|超时/i.test(message)) return 'replyTimeoutError'
  return 'replyUnknownError'
}
