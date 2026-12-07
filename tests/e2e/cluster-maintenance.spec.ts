import { expect, test, type Page } from '@playwright/test'

import { apiData, loginThroughUi } from './support/auth'

async function seedClusterOperator(page: Page): Promise<void> {
  await loginThroughUi(page, {
    user: {
      id: 32,
      userName: 'cluster-operator',
      realName: 'Cluster Operator',
      email: 'cluster@example.test',
      enable2FA: true,
      isNewUser: false,
      permissions: [
        'node.view', 'node.view_all', 'node.telemetry.read', 'node.process.read',
        'cluster.group.read', 'cluster.maintenance.read', 'cluster.maintenance.execute',
      ],
    },
  })
  await page.route('**/api/auth/ws-ticket**', route => route.fulfill(apiData({ ticket: 'cluster-maintenance-ticket', expires: 30 })))
}

test('集群维护向导以结构化快照创建服务重启', async ({ page }) => {
  let submitted: Record<string, unknown> | null = null
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await seedClusterOperator(page)
  await page.route('**/api/nodes**', route => route.fulfill(apiData({
    list: [{ uuid: '11111111-1111-4111-8111-111111111111', name: 'Cluster Node' }],
  })))
  await page.route('**/api/cluster-maintenance-runs**', async route => {
    if (route.request().method() === 'GET') return route.fulfill(apiData([]))
    submitted = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({
      run_id: '22222222-2222-4222-8222-222222222222', status: 'prechecking', action_type: 'system_management',
      action_snapshot: submitted.action_snapshot, target_snapshot: [{ node_uuid: '11111111-1111-4111-8111-111111111111' }],
      batch_policy: {}, failure_reason: '', deadline_at: '', created_at: '', batches: [],
    }))
  })
  await page.route('**/api/cluster-maintenance-runs/22222222-2222-4222-8222-222222222222/timeline/**', route => route.fulfill(apiData([
    { audit_id: 1, phase: 'waiting_approval', status: 'waiting_approval', content: '审批等待', time: '2026-07-16T01:00:00+00:00' },
  ])))

  await page.goto('/node_manager/cluster/maintenance')
  await expect.poll(() => pageErrors).toEqual([])
  await expect(page).toHaveURL(/\/node_manager\/cluster\/workspace\/maintenance/)
  await expect(page.getByRole('heading', { name: '集群滚动维护' })).toBeVisible()
  await page.getByLabel('目标节点').press('ArrowDown')
  await page.getByText('Cluster Node', { exact: true }).last().click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '服务或防火墙', exact: true }).click()
  await page.getByRole('button', { name: '服务维护', exact: true }).click()
  await page.getByLabel('服务标识').fill('sshd')
  await page.getByLabel('维护操作').press('ArrowDown')
  await page.getByText('重启服务', { exact: true }).last().click()
  await page.getByRole('button', { name: '创建滚动维护', exact: true }).click()

  await expect.poll(() => submitted).not.toBeNull()
  expect(submitted).toMatchObject({
    action_type: 'system_management',
    action_snapshot: {
      domain: 'service', operation: 'restart', resource_id: 'sshd', service_ids: [], rule: null, preview_operation: 'create',
    },
  })
  expect(JSON.stringify(submitted)).not.toMatch(/shell|powershell|command/i)
  await page.getByText('prechecking · 1 个节点 · restart', { exact: true }).click()
  await page.getByRole('button', { name: '审计时间线', exact: true }).click()
  await expect(page.getByText('waiting_approval', { exact: true })).toBeVisible()
})

test('集群维护向导以冻结快照创建全局系统更新', async ({ page }) => {
  let submitted: Record<string, unknown> | null = null
  await seedClusterOperator(page)
  await page.route('**/api/nodes**', route => route.fulfill(apiData({
    list: [{ uuid: '33333333-3333-4333-8333-333333333333', name: 'Update Node' }],
  })))
  await page.route('**/api/cluster-maintenance-runs**', async route => {
    if (route.request().method() === 'GET') return route.fulfill(apiData([]))
    submitted = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({
      run_id: '44444444-4444-4444-8444-444444444444', status: 'prechecking', action_type: 'system_maintenance',
      action_snapshot: submitted.action_snapshot, target_snapshot: [{ node_uuid: '33333333-3333-4333-8333-333333333333' }],
      batch_policy: {}, failure_reason: '', deadline_at: '', created_at: '', batches: [],
    }))
  })

  await page.goto('/node_manager/cluster/maintenance')
  await page.getByLabel('目标节点').press('ArrowDown')
  await page.getByText('Update Node', { exact: true }).last().click()
  await page.keyboard.press('Escape')
  await page.getByLabel('维护操作').press('ArrowDown')
  await page.getByText('安装系统安全更新', { exact: true }).last().click()
  await page.getByRole('button', { name: '创建滚动维护', exact: true }).click()

  await expect.poll(() => submitted).not.toBeNull()
  expect(submitted).toMatchObject({
    action_type: 'system_maintenance',
    action_snapshot: { operation: 'install_system_updates', packages: [], query: '', package_kind: 'formula' },
  })
  expect(JSON.stringify(submitted)).not.toMatch(/shell|powershell|command/i)
})

test('集群维护向导以审批快照创建软件包卸载', async ({ page }) => {
  test.setTimeout(60_000)
  let submitted: Record<string, unknown> | null = null
  await seedClusterOperator(page)
  await page.route('**/api/nodes**', route => route.fulfill(apiData({
    list: [{ uuid: '55555555-5555-4555-8555-555555555555', name: 'Removal Node' }],
  })))
  await page.route('**/api/cluster-maintenance-runs**', async route => {
    if (route.request().method() === 'GET') return route.fulfill(apiData([]))
    submitted = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({
      run_id: '66666666-6666-4666-8666-666666666666', status: 'prechecking', action_type: 'system_maintenance',
      action_snapshot: submitted.action_snapshot, target_snapshot: [{ node_uuid: '55555555-5555-4555-8555-555555555555' }],
      batch_policy: {}, failure_reason: '', deadline_at: '', created_at: '', batches: [],
    }))
  })

  await page.goto('/node_manager/cluster/maintenance')
  await page.getByLabel('目标节点').press('ArrowDown')
  await page.getByText('Removal Node', { exact: true }).last().click()
  await page.keyboard.press('Escape')
  await page.getByLabel('维护操作').press('ArrowDown')
  await page.getByText('卸载指定软件包', { exact: true }).last().click()
  await page.getByLabel('软件包名（逗号分隔）').fill('unused-package')
  await page.getByRole('button', { name: '创建滚动维护', exact: true }).click()

  await expect.poll(() => submitted).not.toBeNull()
  expect(submitted).toMatchObject({
    action_type: 'system_maintenance',
    action_snapshot: { operation: 'remove_packages', packages: ['unused-package'], query: '', package_kind: 'formula' },
  })
  expect(JSON.stringify(submitted)).not.toMatch(/shell|powershell|command/i)
})

test('集群维护向导将节点组和标签范围固化为可见节点 UUID', async ({ page }) => {
  let submitted: Record<string, unknown> | null = null
  await seedClusterOperator(page)
  await page.route('**/api/nodes**', route => route.fulfill(apiData({
    list: [
      { uuid: '12121212-1212-4212-8212-121212121212', name: 'Group Node', tags: [] },
      { uuid: '13131313-1313-4313-8313-131313131313', name: 'Tagged Node', tags: ['gpu'] },
    ],
  })))
  await page.route('**/api/groups/**', route => route.fulfill(apiData({
    list: [{ id: 7, name: 'Canary group' }],
  })))
  await page.route('**/api/groups/7/resolved-nodes**', route => route.fulfill(apiData({
    nodes: [{ uuid: '12121212-1212-4212-8212-121212121212' }],
  })))
  await page.route('**/api/cluster-maintenance-runs**', async route => {
    if (route.request().method() === 'GET') return route.fulfill(apiData([]))
    submitted = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({
      run_id: '14141414-1414-4414-8414-141414141414', status: 'prechecking', action_type: 'system_maintenance',
      action_snapshot: submitted.action_snapshot, target_snapshot: [], batch_policy: {}, failure_reason: '', deadline_at: '', created_at: '', batches: [],
    }))
  })

  await page.goto('/node_manager/cluster/maintenance')
  await page.getByRole('combobox', { name: '从节点组添加' }).press('ArrowDown')
  await page.getByText('Canary group', { exact: true }).last().click()
  await page.getByRole('button', { name: '展开并添加', exact: true }).click()
  await page.getByRole('combobox', { name: '按标签添加' }).press('ArrowDown')
  await page.getByText('gpu', { exact: true }).last().click()
  await page.getByTestId('cluster-maintenance-add-tag').click()
  await page.getByRole('button', { name: '创建滚动维护', exact: true }).click()

  await expect.poll(() => submitted).not.toBeNull()
  expect(submitted).toMatchObject({
    node_uuids: ['12121212-1212-4212-8212-121212121212', '13131313-1313-4313-8313-131313131313'],
    action_type: 'system_maintenance',
  })
})

test('补丁态势预填的分组和标签范围只固化可见节点', async ({ page }) => {
  let submitted: Record<string, unknown> | null = null
  await seedClusterOperator(page)
  await page.route('**/api/nodes**', route => route.fulfill(apiData({
    list: [
      { uuid: '15151515-1515-4515-8515-151515151515', name: 'Patched Group Node', tags: [] },
      { uuid: '16161616-1616-4616-8616-161616161616', name: 'Patched Tag Node', tags: ['role:worker'] },
    ],
  })))
  await page.route('**/api/groups/**', route => route.fulfill(apiData({ list: [{ id: 9, name: 'Patch group' }] })))
  await page.route('**/api/groups/9/resolved-nodes**', route => route.fulfill(apiData({
    nodes: [{ uuid: '15151515-1515-4515-8515-151515151515' }, { uuid: 'not-visible-node' }],
  })))
  await page.route('**/api/cluster-maintenance-runs**', async route => {
    if (route.request().method() === 'GET') return route.fulfill(apiData([]))
    submitted = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({
      run_id: '17171717-1717-4717-8717-171717171717', status: 'prechecking', action_type: 'system_maintenance',
      action_snapshot: submitted.action_snapshot, target_snapshot: [], batch_policy: {}, failure_reason: '', deadline_at: '', created_at: '', batches: [],
    }))
  })

  await page.goto('/node_manager/cluster/workspace/maintenance?remediation_packages=openssl&target_group_ids=9&target_tags=role%3Aworker')
  await expect(page.getByLabel('软件包名（逗号分隔）')).toHaveValue('openssl')
  const createRun = page.getByRole('button', { name: '创建滚动维护', exact: true })
  await expect(createRun).toBeEnabled()
  await createRun.click()
  await expect.poll(() => submitted).not.toBeNull()
  expect(submitted).toMatchObject({
    node_uuids: ['15151515-1515-4515-8515-151515151515', '16161616-1616-4616-8616-161616161616'],
    action_snapshot: { operation: 'upgrade_packages', packages: ['openssl'] },
  })
})

test('集群维护向导以每节点冻结 Docker 预览创建清理任务', async ({ page }) => {
  let submitted: Record<string, unknown> | null = null
  await seedClusterOperator(page)
  await page.route('**/api/nodes**', route => route.fulfill(apiData({
    list: [{ uuid: '77777777-7777-4777-8777-777777777777', name: 'Docker Node' }],
  })))
  await page.route('**/api/nodes/77777777-7777-4777-8777-777777777777/maintenance-previews/docker**', async route => {
    if (route.request().method() === 'POST') return route.fulfill(apiData({ preview_id: '88888888-8888-4888-8888-888888888888', status: 'requested' }))
    return route.fulfill(apiData({
      preview_id: '88888888-8888-4888-8888-888888888888', node_uuid: '77777777-7777-4777-8777-777777777777', kind: 'docker', status: 'ready', snapshot: {}, snapshot_sha256: 'a'.repeat(64),
      expires_at: '', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null,
      items: [{ resource_type: 'image', resource_id: 'sha256:unused', reclaimable_bytes: 32, protected: false, selectable: true, protection_reason: '' }],
    }))
  })
  await page.route('**/api/cluster-maintenance-runs**', async route => {
    if (route.request().method() === 'GET') return route.fulfill(apiData([]))
    submitted = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({ run_id: '99999999-9999-4999-8999-999999999999', status: 'prechecking', action_type: 'maintenance_preview', action_snapshot: submitted.action_snapshot, target_snapshot: [], batch_policy: {}, failure_reason: '', deadline_at: '', created_at: '', batches: [] }))
  })

  await page.goto('/node_manager/cluster/maintenance')
  await page.getByLabel('目标节点').press('ArrowDown')
  await page.getByText('Docker Node', { exact: true }).last().click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Docker 清理', exact: true }).click()
  await page.getByRole('button', { name: '采集 Docker 预览', exact: true }).click()
  await page.getByRole('button', { name: '刷新预览', exact: true }).click()
  await page.getByText(/Docker Node · ready/, { exact: true }).click()
  await page.locator('.cluster-maintenance__docker-preview input[type="checkbox"]').first().check()
  await page.getByRole('button', { name: '创建滚动维护', exact: true }).click()

  await expect.poll(() => submitted).not.toBeNull()
  expect(submitted).toMatchObject({
    action_type: 'maintenance_preview',
    action_snapshot: { selections: [{ node_uuid: '77777777-7777-4777-8777-777777777777', preview_id: '88888888-8888-4888-8888-888888888888', snapshot_sha256: 'a'.repeat(64), resource_ids: ['sha256:unused'], allow_volume_deletion: false }] },
  })
})

test('集群维护向导以每节点冻结包缓存预览创建清理任务', async ({ page }) => {
  let submitted: Record<string, unknown> | null = null
  await seedClusterOperator(page)
  await page.route('**/api/nodes**', route => route.fulfill(apiData({
    list: [{ uuid: '18181818-1818-4818-8818-181818181818', name: 'Package Cache Node' }],
  })))
  await page.route('**/api/nodes/18181818-1818-4818-8818-181818181818/maintenance-previews/package-cache**', async route => {
    if (route.request().method() === 'POST') return route.fulfill(apiData({ preview_id: '19191919-1919-4919-8919-191919191919', status: 'requested' }))
    return route.fulfill(apiData({
      preview_id: '19191919-1919-4919-8919-191919191919', node_uuid: '18181818-1818-4818-8818-181818181818', kind: 'package-cache', status: 'ready', snapshot: {}, snapshot_sha256: 'b'.repeat(64),
      expires_at: '', error_message: '', approval_request_id: '', selected_resource_ids: [], execution_result: {}, executed_at: null,
      items: [{ resource_type: 'package_cache', resource_id: 'apt-get:download', reclaimable_bytes: 32, protected: false, selectable: true, protection_reason: '' }],
    }))
  })
  await page.route('**/api/cluster-maintenance-runs**', async route => {
    if (route.request().method() === 'GET') return route.fulfill(apiData([]))
    submitted = route.request().postDataJSON() as Record<string, unknown>
    return route.fulfill(apiData({ run_id: '20202020-2020-4020-8020-202020202020', status: 'prechecking', action_type: 'package_cache_preview', action_snapshot: submitted.action_snapshot, target_snapshot: [], batch_policy: {}, failure_reason: '', deadline_at: '', created_at: '', batches: [] }))
  })

  await page.goto('/node_manager/cluster/maintenance')
  await page.getByLabel('目标节点').press('ArrowDown')
  await page.getByText('Package Cache Node', { exact: true }).last().click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '包缓存清理', exact: true }).click()
  await page.getByTestId('cluster-package-cache-preview-request').click()
  await page.getByTestId('cluster-package-cache-preview-refresh').click()
  await page.getByText('Package Cache Node · ready', { exact: true }).click()
  await page.getByRole('checkbox', { name: '选择缓存来源 apt-get:download' }).check()
  await page.getByRole('button', { name: '创建滚动维护', exact: true }).click()
  await expect.poll(() => submitted).not.toBeNull()
  expect(submitted).toMatchObject({
    action_type: 'package_cache_preview',
    action_snapshot: { selections: [{ node_uuid: '18181818-1818-4818-8818-181818181818', preview_id: '19191919-1919-4919-8919-191919191919', snapshot_sha256: 'b'.repeat(64), resource_ids: ['apt-get:download'], allow_volume_deletion: false }] },
  })
})
