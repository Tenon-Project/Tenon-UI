import { expect, type Page, test } from '@playwright/test'

const ACCESS_TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkZXZlbG9wZXIifQ.signature'

function apiJson(data: unknown, status = 200) {
  return {
    status,
    contentType: 'application/json',
    body: JSON.stringify(data),
  }
}

function apiData(data: unknown, status = 200) {
  return apiJson({ data }, status)
}

async function mockUnhandledApiFallback(page: Page) {
  await page.route('**/api/**', route => {
    if (!new URL(route.request().url()).pathname.startsWith('/api/')) {
      return route.continue()
    }
    return route.fulfill(apiJson({ status: 1, data: [] }))
  })
}

async function authenticate(page: Page, permissions: string[]) {
  await page.route('**/api/install/status**', route => route.fulfill(apiJson({
    status: 1,
    installed: true,
    data: { installed: true },
  })))
  await page.route('**/api/auth/status**', route => route.fulfill(apiJson({
    status: 1,
    data: { authenticated: true, user_id: 42 },
  })))
  await page.route('**/api/users/me**', route => route.fulfill(apiJson({
    data: {
      id: 42,
      userName: permissions.includes('plugin.develop') ? 'developer' : 'viewer',
      realName: permissions.includes('plugin.develop') ? 'Plugin Developer' : 'Viewer',
      email: 'dev@example.test',
      enable2FA: true,
      isNewUser: false,
      permissions,
    },
  })))
  await page.route('**/api/settings/server-config**', route => route.fulfill(apiJson({
    status: 1,
    data: {
      init: true,
      installed: true,
      webSite_name: 'Tenon',
      forceTwoFactorBind: false,
      email_configured: true,
    },
  })))
}

async function seedAuthStorage(page: Page) {
  await page.goto('/login')
  await page.evaluate(({ token }) => {
    localStorage.setItem('tenon-locale', 'zh-CN')
    localStorage.setItem('authStorageMode', 'session')
    sessionStorage.setItem('accessToken', token)
    sessionStorage.setItem('loginStatus', 'true')
    localStorage.setItem('accessToken', token)
    localStorage.setItem('loginStatus', 'true')
  }, { token: ACCESS_TOKEN })
  await page.reload()
  await page.waitForLoadState('networkidle').catch(() => {})
}

async function mockDevtoolsApis(page: Page) {
  await page.route('**/api/plugins/', route => route.fulfill(apiData([
    {
      id: 'example-agent',
      name: 'Agent Core',
      version: '2.0.0',
      status: 'enabled',
      description: 'E2E plugin fixture',
    },
  ])))
  await page.route('**/api/plugins/components', route => route.fulfill(apiData([])))
  await page.route('**/api/plugins/slots/**', route => route.fulfill(apiData([])))
  await page.route('**/api/plugins/devtools/catalog', route => route.fulfill(apiData({
    capabilities: {
      realtime: '>=1',
      preferences: '>=1',
      storage: '>=1',
      devtools: '>=1',
    },
    frontend_sdk: [
      'usePluginSDK',
      'usePluginUpload',
      'usePluginUserPreference',
      'usePluginTheme',
      'usePluginDebug',
    ],
    frontend_ui: [
      'PluginDataTable',
      'PluginSchemaForm',
      'PluginTaskProgress',
      'PluginObjectBrowser',
    ],
    commands: [
      'plugin validate',
      'plugin test contract',
      'plugin analyze',
      'plugin profile',
    ],
  })))
  await page.route('**/api/plugins/example-agent/devtools/diagnostics', route => route.fulfill(apiData({
    manifest: {
      sdk_version: '^2.0',
      package_format: 2,
      capabilities: {
        realtime: '>=1',
        preferences: '>=1',
        storage: '>=1',
        devtools: '>=1',
      },
    },
    registry: {
      api_routes: [
        {
          path: 'health',
          methods: ['GET'],
          response_schema: { type: 'object', properties: { ok: { type: 'boolean', default: true } } },
        },
        {
          path: 'sessions/<str:session_id>',
          methods: ['GET', 'DELETE'],
          query_schema: { type: 'object', properties: { include_messages: { type: 'boolean', default: false } } },
          response_schema: { type: 'object', properties: { session_id: { type: 'string', example: 'demo-session_id' } } },
        },
      ],
      websocket_routes: [{ path: 'events' }],
      events: 2,
      plugin_hooks: [
        {
          name: 'before_sync',
          description: '同步前检查',
          source: 'backend/hooks.py',
          payload_schema: {
            type: 'object',
            properties: {
              target: { type: 'string', example: 'node-1' },
            },
          },
        },
      ],
      node_actions: [
        {
          name: 'restart_service',
          full_action: 'plugin:example-agent:restart_service',
          description: '重启服务',
          needs_signature: true,
          source: 'backend/hooks.py',
          payload_schema: {
            type: 'object',
            properties: {
              service: { type: 'string', default: 'nginx' },
            },
          },
        },
      ],
      database_models: [
        {
          name: 'AIAgentSession',
          table: 'plugin_agent_core_session',
          source: 'backend/hooks.py',
          field_definitions: [
            { name: 'id', type: 'uuid', primary_key: true },
            { name: 'user_id', type: 'int', index: true },
          ],
          foreign_keys: [
            { field: 'user_id', to: 'auth.User', column: 'id' },
          ],
        },
      ],
      audit_actions: [
        {
          action: 'operation.approve',
          module: '插件:example-agent',
          description: 'Agent 操作审批通过',
        },
      ],
      frontend_components: 3,
      preferences: 1,
    },
    runtime_usage: {
      frontend_sdk: ['usePluginUpload', 'usePluginTheme'],
      frontend_ui: ['PluginSchemaForm', 'PluginTaskProgress'],
      scanned_files: 2,
      scanned_bytes: 1024,
      truncated: false,
      available: true,
      source: 'frontend',
    },
    artifacts: {
      latest_devtools_job: null,
    },
  })))
  await page.route('**/api/plugins/devtools/validate', route => route.fulfill(apiData({
    queued: true,
    reused: false,
    job: {
      job_id: '11111111-1111-1111-1111-111111111111',
      job_type: 'validate',
      status: 'queued',
    },
  })))
  await page.route('**/api/plugins/devtools/test', route => route.fulfill(apiData({
    queued: true,
    reused: false,
    job: {
      job_id: '22222222-2222-2222-2222-222222222222',
      job_type: 'test',
      status: 'queued',
    },
  })))
  await page.route('**/api/plugins/devtools/analyze', route => route.fulfill(apiData({
    queued: true,
    job: {
      job_id: '33333333-3333-3333-3333-333333333333',
      job_type: 'analyze',
      status: 'queued',
    },
  })))
  await page.route('**/api/plugins/devtools/profile', route => route.fulfill(apiData({
    queued: true,
    job: {
      job_id: '44444444-4444-4444-4444-444444444444',
      job_type: 'profile',
      status: 'queued',
    },
  })))
  await page.route('**/api/plugins/devtools/jobs/*', route => route.fulfill(apiData({
    job: {
      job_id: route.request().url().split('/').pop(),
      job_type: 'validate',
      status: 'succeeded',
      result: { valid: true, warnings: [] },
    },
  })))
  await page.route('**/api/plugins/example-agent/devtools/trace-sessions', route => {
    if (route.request().method() === 'POST') {
      return route.fulfill(apiData({
        trace_session: {
          session_id: 'trace-session-1',
          status: 'active',
          expires_at: '2026-07-06T12:00:00Z',
        },
      }))
    }
    return route.fulfill(apiData({ sessions: [], events: [] }))
  })
  await page.route('**/api/plugins/example-agent/devtools/traces**', route => route.fulfill(apiData({
    sessions: [
      {
        session_id: 'trace-session-1',
        status: 'active',
        expires_at: '2026-07-06T12:00:00Z',
      },
    ],
    events: [
      {
        event_type: 'api.probe',
        message: 'health route checked',
      },
    ],
  })))
  await page.route('**/api/plugins/example-agent/devtools/api-probe', route => route.fulfill(apiData({
    ok: true,
    route_path: 'health',
    via: 'PluginRouteAPIView',
  })))
  await page.route('**/api/plugins/example-agent/devtools/stream-probe', route => route.fulfill(apiData({
    plugin_id: 'example-agent',
    streams: [
      { stream_id: 'plugin/example-agent/dev-log', owned_by_plugin: true },
    ],
    redacted: true,
  })))
  await page.route('**/api/plugins/example-agent/devtools/storage-probe', route => route.fulfill(apiData({
    plugin_id: 'example-agent',
    storage: {
      prefix: 'exports',
      object_count: 2,
      returns_sensitive_values: false,
      note: 'storage-probe 只返回脱敏摘要',
    },
  })))
  await page.route('**/api/plugins/example-agent/devtools/source-map', route => route.fulfill(apiData({
    plugin_id: 'example-agent',
    sourcemap_id: 'sm-1',
    private_upload_supported: true,
    entries: [{ entry: 'frontend/App.vue', source: 'frontend/App.vue' }],
  })))
  await page.route('**/api/plugins/example-agent/devtools/stacktrace-symbolicate', route => route.fulfill(apiData({
    frames: [
      {
        file: 'frontend/App.vue',
        line: 12,
        column: 5,
      },
    ],
  })))
  await page.route('**/api/plugins/example-agent/devtools/models/*/rows**', route => {
    const url = new URL(route.request().url())
    const currentPage = Number(url.searchParams.get('page') || '1')
    return route.fulfill(apiData({
      model: {
        name: 'AIAgentSession',
        table: 'plugin_agent_core_session',
      },
      table: 'plugin_agent_core_session',
      declared_fields: [
        { name: 'id', type: 'uuid', primary_key: true },
        { name: 'user_id', type: 'int', foreign_key: { to: 'auth.User', column: 'id' } },
      ],
      relations: [
        { field: 'user_id', to: 'auth.User', table: 'auth_user', column: 'id', declared: false, inferred: true },
      ],
      columns: [
        { name: 'id', type_code: 'uuid', primary_key: true, declared: { type: 'uuid' } },
        {
          name: 'user_id',
          type_code: 'int',
          indexed: true,
          foreign_keys: [{ table: 'auth_user', column: 'id' }],
          declared: { type: 'int', foreign_key: { to: 'auth.User', column: 'id' } },
        },
      ],
      rows: [
        { id: currentPage === 2 ? 'session-2' : 'session-1', user_id: currentPage === 2 ? 43 : 42 },
      ],
      pagination: {
        page: currentPage,
        page_size: 25,
        total: 30,
        max_page: 2,
        has_previous: currentPage > 1,
        has_next: currentPage < 2,
      },
      available: true,
    }))
  })
  await page.route('**/api/plugins/example-agent/devtools/audit**', route => route.fulfill(apiData({
    module_prefix: '插件:example-agent',
    definitions: [
      { action: 'operation.approve', module: '插件:example-agent', description: 'Agent 操作审批通过' },
    ],
    rows: [
      {
        id: 1,
        time: '2026-07-06T12:00:00Z',
        action: 'operation.approve',
        action_id: 'operation.approve',
        content: '审批通过',
      },
    ],
    pagination: { page: 1, page_size: 25, total: 1, max_page: 1, has_previous: false, has_next: false },
  })))
  await page.route('**/api/plugins/example-agent/devtools/hook-probe', route => route.fulfill(apiData({
    dry_run: true,
    hook: { name: 'before_sync' },
    payload: { target: 'node-1' },
    message: '未设置 confirm=true，未执行 Hook',
  })))
  await page.route('**/api/plugins/example-agent/devtools/action-probe', route => route.fulfill(apiData({
    dry_run: true,
    action: { name: 'restart_service' },
    full_action: 'plugin:example-agent:restart_service',
    payload: { service: 'nginx' },
    message: '未设置 confirm=true，未执行节点 Action',
  })))
}

test.describe('插件开发者工具浏览器验收', () => {
  test('plugin.develop 用户可完成诊断、模型、审计、Hook、Action、命令、Trace 和 Probe 操作', async ({ page }) => {
    await mockUnhandledApiFallback(page)
    await authenticate(page, ['plugin.develop'])
    await mockDevtoolsApis(page)
    await seedAuthStorage(page)

    await page.goto('/plugins/devtools')

    await expect(page.getByRole('heading', { name: '插件开发者工具' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Agent Core' })).toBeVisible()
    await expect(page.getByRole('tab', { name: '源码定位' })).toHaveCount(0)
    await expect(page.getByText('SDK: ^2.0')).toBeVisible()
    await expect(page.getByText('usePluginUpload', { exact: true })).toBeVisible()
    await expect(page.getByText('PluginSchemaForm', { exact: true })).toBeVisible()

    await page.getByRole('tab', { name: '模型' }).click()
	    await expect(page.getByLabel('模型')).toHaveValue('AIAgentSession')
	    await expect(page.getByRole('cell', { name: 'user_id' }).first()).toBeVisible()
	    await expect(page.getByRole('cell', { name: 'auth_user.id', exact: true })).toBeVisible()
	    await expect(page.getByRole('cell', { name: 'session-1' })).toBeVisible()
	    await expect(page.getByText('共 30 条').first()).toBeVisible()
	    await page.getByRole('button', { name: '2' }).click()
	    await expect(page.getByRole('cell', { name: 'session-2' })).toBeVisible()

    await page.getByRole('tab', { name: '审计' }).click()
    await expect(page.getByText('operation.approve').first()).toBeVisible()
    await expect(page.getByRole('cell', { name: '审批通过' })).toBeVisible()
    await expect(page.getByText('插件:example-agent', { exact: true })).toBeVisible()

    await page.getByRole('tab', { name: 'Hook' }).click()
    // 代码编辑器由 Monaco 承载，可见内容不在 input 元素里，
    // 这里读取编辑器同步到容器的 data-editor-value 镜像值。
    await expect(page.getByLabel('Payload JSON').first()).toHaveAttribute('data-editor-value', '{\n  "target": "node-1"\n}')
    await expect(page.getByText('Payload Schema: 可用').first()).toBeVisible()
    await page.getByRole('button', { name: '运行 Hook 探测' }).click()
    await expect(page.getByText('未设置 confirm=true，未执行 Hook').first()).toBeVisible()

    await page.getByRole('tab', { name: '节点动作' }).click()
    // 两个面板的编辑器同时挂载（切换用 v-show），需要限定到可见的那个。
    await expect(page.getByLabel('Payload JSON').locator('visible=true').first()).toHaveAttribute('data-editor-value', '{\n  "service": "nginx"\n}')
    await expect(page.getByText('需要签名').first()).toBeVisible()
    await page.getByRole('button', { name: '运行节点动作探测' }).click()
    await expect(page.getByText('plugin:example-agent:restart_service').first()).toBeVisible()

    await page.getByRole('tab', { name: '命令' }).click()
    await page.getByRole('button', { name: '校验' }).click()
    await expect(page.getByText('任务: validate')).toBeVisible()

    await page.getByRole('tab', { name: 'Trace' }).click()
    await expect(page.getByText('前端', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '开始' }).click()
    await expect(page.getByRole('cell', { name: 'trace-session-1' })).toBeVisible()
    await expect(page.getByText('api.probe', { exact: true })).toBeVisible()

    await page.getByRole('tab', { name: '探测' }).click()
    await expect(page.getByText('选择已注册的插件 API 路由，自动填充请求方法和路径参数。')).toBeVisible()
    await expect(page.getByText('最终路径')).toBeVisible()
    const routeSelector = page.getByRole('combobox', { name: '路由' })
    await routeSelector.click()
    await routeSelector.fill('session_id')
	    await page.getByRole('option', { name: 'sessions/<str:session_id>' }).click()
	    await expect(page.getByLabel('路径参数：session_id')).toHaveValue('demo-session_id')
	    await expect(page.getByText('include_messages')).toBeVisible()
	    await expect(page.getByText('布尔 · 可选')).toBeVisible()
	    await page.getByText('查看请求 JSON 预览').click()
	    await expect(page.getByLabel('Query JSON')).toHaveAttribute('data-editor-value', '{\n  "include_messages": false\n}')
    await expect(page.getByText('sessions/demo-session_id')).toBeVisible()
    await page.getByRole('button', { name: '运行 API 探测' }).click()
    await expect(page.getByText('PluginRouteAPIView', { exact: true })).toBeVisible()
    await page.getByLabel('Stream ID').fill('dev-log')
    await page.getByRole('button', { name: '实时流探测' }).click()
    await expect(page.getByText('实时流数量', { exact: true })).toBeVisible()
    await page.getByLabel('存储前缀').fill('exports')
    await page.getByRole('button', { name: '存储探测' }).click()
    await expect(page.getByText('返回敏感值', { exact: true })).toBeVisible()
    await expect(page.getByText('对象数量', { exact: true })).toBeVisible()
  })

  test('无插件开发权限用户直接访问工作台会进入 403', async ({ page }) => {
    await mockUnhandledApiFallback(page)
    await authenticate(page, [])
    await mockDevtoolsApis(page)
    await seedAuthStorage(page)

    await page.goto('/plugins/devtools')

    await expect(page).toHaveURL('/plugins/devtools')
    await expect(page.getByText('403')).toBeVisible()
  })

  test('移动端仍能打开诊断入口并展示核心能力目录', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockUnhandledApiFallback(page)
    await authenticate(page, ['plugin.develop'])
    await mockDevtoolsApis(page)
    await seedAuthStorage(page)

    await page.goto('/plugins/devtools')

    await expect(page.getByRole('heading', { name: '插件开发者工具' })).toBeVisible()
    await expect(page.getByText('usePluginUpload', { exact: true })).toBeVisible()
    await expect(page.getByText('PluginTaskProgress', { exact: true })).toBeVisible()
  })
})
