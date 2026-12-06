export const API_PREFIX = '/api'

export const apiPath = (path: string): string => (
  `${API_PREFIX}${path.startsWith('/') ? path : `/${path}`}`
)

export const apiAuthPath = (path: string): string => apiPath(`/auth${path.startsWith('/') ? path : `/${path}`}`)

export const apiUsersPath = (path = ''): string => apiPath(`/users${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const apiNodesPath = (path = ''): string => apiPath(`/nodes${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const apiPluginsPath = (path = ''): string => apiPath(`/plugins${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const apiOAuth2Path = (path = ''): string => apiPath(`/oauth2${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const apiScreenPath = (path = ''): string => apiPath(`/screen${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const apiPermissionsPath = (path = ''): string => apiPath(`/permissions${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const apiAuditPath = (path = ''): string => apiPath(`/audit${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

/** Guard 审批与操作确认端点前缀 `api/guard/`。 */
export const apiGuardPath = (path = ''): string => apiPath(`/guard${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const apiGroupTasksPath = (path = ''): string => apiPath(`/group-tasks${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const apiExecutePath = (path = ''): string => apiPath(`/execute${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const apiFilesPath = (path = ''): string => apiPath(`/files${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

export const agentApiPath = (path = ''): string => apiPath(`/agent${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

/** 开放 API 凭据（MCP/外部通道）管理面端点前缀 `api/api_keys/`（owner=apps.core.api_key）。 */
export const apiApiKeysPath = (path = ''): string => apiPath(`/api_keys${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

/** MCP step-up consent 会话端点前缀 `api/oauth/mcp/stepup/`（票据/check/approve/deny）。 */
export const apiMcpStepUpPath = (path = ''): string => apiPath(`/oauth/mcp/stepup${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

/** OAuth token 端点 `api/oauth/token`（client_credentials / authorization_code）。 */
export const apiOAuthTokenPath = apiPath('/oauth/token')

/** 帮助文档资源路径前缀（帮助受权资源 URL 识别：截图转下载票据 / 安全图片过滤）。 */
export const HELP_ASSETS_PATH_PREFIX = apiPath('/help/assets/')
