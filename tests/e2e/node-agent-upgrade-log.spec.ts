import { expect, test } from '@playwright/test'
import { loginThroughUi } from './support/auth'
import { INSTALL_NODE_UUID, INSTALL_NODE_NAME, installOperatorPermissions, mockOfflineNode } from './support/nodeInstallStatus'

test('gRPC 升级真实状态流更新日志、历史和节点版本，不重新加载页面', async ({ page }) => {
  const permissions = [...installOperatorPermissions, 'node.maintenance.manage']
  await loginThroughUi(page, {
    user: { id: 61, userName: 'install-operator', realName: 'Install Operator', email: 'install-operator@example.test', permissions },
  })
  await mockOfflineNode(page, { permissions, state: { latestTask: null }, reported: true })
  let version = '2.0.0'
  let overviewReads = 0
  const operation = {
    operation_id: '11111111-1111-4111-8111-111111111111',
    node_uuid: INSTALL_NODE_UUID,
    request_id: '22222222-2222-4222-8222-222222222222',
    status: 'running', error_code: '', error_message: '', target_version: '2.1.0',
    created_at: '2026-12-28T10:00:00Z', sent_at: '2026-12-28T10:00:01Z',
    started_at: '2026-12-28T10:00:02Z', result: { percent: 0, logs: [] },
  }
  let final = false
  let streamRequests = 0
  const api = (data: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 1, data }) })
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/overview**`, route => {
    overviewReads += 1
    return route.fulfill(api({ base_info: {
      node_uuid: INSTALL_NODE_UUID, node_name: INSTALL_NODE_NAME, node_online: true,
      agent_version: version, latest_agent_version: '2.1.0', upgrade_available: version !== '2.1.0',
      safe_flags: { node_upgrade: true }, node_system_info: { system_type: 'Linux' },
    }, usage: null }))
  })
  await page.route('**/api/nodes/agent-releases', route => route.fulfill(api({ latest_version: '2.1.0', releases: [] })))
  const finished = {
    ...operation, status: 'succeeded', completed_at: '2026-12-28T10:00:04Z',
    result: { percent: 100, logs: [
      { time: '2026-12-28T10:00:03Z', phase: 'progress', message: '更新依赖', percent: 65 },
      { time: '2026-12-28T10:00:04Z', phase: 'completed', message: '升级完成', percent: 100 },
    ] },
  }
  await page.route(`**/api/nodes/${INSTALL_NODE_UUID}/system-maintenance/agent-upgrades`, route =>
    route.fulfill(api({ items: [final ? finished : operation] })))
  await page.route(`**/api/nodes/system-maintenance/operations/${operation.operation_id}/stream**`, route => {
    streamRequests += 1
    final = true
    version = '2.1.0'
    const frame = JSON.stringify({ operation_id: operation.operation_id, event: 'agent_upgrade', operation: finished })
    return route.fulfill({ status: 200, contentType: 'text/event-stream', body: `event: node.system_maintenance\ndata: ${frame}\n\n` })
  })
  await page.goto(`/node_manager/node?uuid=${INSTALL_NODE_UUID}&tab=install`)
  await expect(page.getByTestId('agent-upgrade-banner')).toBeVisible()
  await expect(page.getByTestId('agent-upgrade-log')).toContainText('更新依赖')
  await expect(page.getByTestId('agent-upgrade-history')).toContainText('升级成功')
  await expect(page.getByTestId('agent-upgrade-history')).not.toContainText('--')
  await expect(page.getByTestId('agent-upgrade-banner')).not.toContainText('将优先通过在线 gRPC')
  await expect(page.getByTestId('agent-current-version')).toHaveText('v2.1.0')
  await expect(page.locator(".node-context__status").filter({ hasText: "v2.1.0" })).toHaveCount(1)
  await expect(page.getByTestId("header-upgrade-badge")).toHaveCount(0)
  expect(streamRequests).toBeGreaterThan(0)
  expect(overviewReads).toBeGreaterThanOrEqual(2)
})
