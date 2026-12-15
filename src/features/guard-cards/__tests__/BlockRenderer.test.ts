import { mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { describe, expect, it } from 'vitest'
import BlockRenderer from '../core/blocks/BlockRenderer.vue'
import type { GuardPreviewBlock } from '@/shared/api/guard'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

function renderBlocks(blocks: GuardPreviewBlock[]) {
  return mount(BlockRenderer, {
    props: { blocks },
    global: {
      plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
    },
  })
}

describe('BlockRenderer', () => {
  it('renders all v2 preview blocks accurately', async () => {
    const blocks: GuardPreviewBlock[] = [
      {
        type: 'targets',
        kind: 'nodes',
        total: 8,
        items: Array.from({ length: 8 }, (_, idx) => ({
          id: `n-${idx + 1}`,
          label: `node-${idx + 1}.internal`,
          status: idx === 0 ? 'online' : idx === 1 ? 'offline' : 'unknown',
          note: idx === 0 ? 'primary' : undefined,
        })),
      },
      {
        type: 'code',
        language: 'bash',
        code: 'echo "<img src=x onerror=alert(1)>" && rm -rf /tmp/test',
        danger_spans: [{ start: 38, end: 57, reason: '递归删除路径' }],
      },
      {
        type: 'files',
        items: [
          {
            name: 'nginx.conf',
            size: 2048,
            dest_path: '/etc/nginx/nginx.conf',
            overwrite: true,
            sha256_short: 'abcdef12',
          },
        ],
      },
      {
        type: 'plan',
        strategy: 'rolling',
        steps: [
          { label: '批次 1 发布', detail: '先更新灰度节点', at: '2026-12-13T10:00:00Z', batch: 1 },
        ],
      },
      {
        type: 'diff',
        before: 'workers: 2',
        after: 'workers: 4',
      },
      {
        type: 'impact',
        reversible: true,
        undo_window_s: 300,
        factors: [
          { label_key: 'guard.kindLabels.cluster.command.execute', risk: 3, detail: '影响在线节点' },
        ],
      },
      {
        type: 'key_values',
        items: [
          ['environment', 'production'],
          ['task_strategy', 'cordon + drain'],
          ['api_token', '***'],
        ],
        redacted_keys: ['api_token'],
      },
      {
        type: 'tool_args',
        tool_name: 'exec_shell',
        tool_title: '执行命令',
        rationale: '重启网关服务',
        args: [
          { key: 'command', value: 'systemctl restart nginx' },
          { key: 'token', value: '***', redacted: true },
        ],
      },
    ]

    const wrapper = renderBlocks(blocks)

    // Targets collapsed at 6 initially, expandable to 8, and localized target kind
    expect(wrapper.find('[data-test="block-targets"]').text()).toContain('节点')
    expect(wrapper.find('[data-test="targets-total"]').text()).toContain('8')
    expect(wrapper.findAll('[data-test="target-item"]')).toHaveLength(6)
    await wrapper.find('[data-test="targets-toggle"]').trigger('click')
    expect(wrapper.findAll('[data-test="target-item"]')).toHaveLength(8)

    // CodeBlock: safe split rendering without HTML injection
    const codeBlock = wrapper.find('[data-test="block-code"]')
    expect(codeBlock.find('img').exists()).toBe(false)
    expect(codeBlock.text()).toContain('<img src=x onerror=alert(1)>')
    const dangerSpan = codeBlock.find('[data-test="code-danger-span"]')
    expect(dangerSpan.text()).toBe('rm -rf /tmp/test')
    expect(dangerSpan.attributes('title')).toBe('递归删除路径')
    expect(codeBlock.text()).toContain('递归删除路径')

    // FilesBlock
    expect(wrapper.find('[data-test="file-overwrite-badge"]').text()).toContain('覆盖已有文件')
    expect(wrapper.find('[data-test="block-files"]').text()).toContain('2.00 KB')
    expect(wrapper.find('[data-test="block-files"]').text()).toContain('abcdef12')

    // PlanBlock & DiffBlock & ImpactBlock
    expect(wrapper.find('[data-test="block-plan"]').text()).toContain('滚动执行')
    expect(wrapper.find('[data-test="block-plan"]').text()).toContain('批次 1 发布')
    expect(wrapper.find('[data-test="diff-line-removed"]').text()).toContain('workers: 2')
    expect(wrapper.find('[data-test="diff-line-added"]').text()).toContain('workers: 4')
    expect(wrapper.find('[data-test="impact-reversibility"]').text()).toContain('操作可撤销')
    expect(wrapper.find('[data-test="impact-reversibility"]').text()).toContain('300')
    expect(wrapper.find('[data-test="impact-factor"]').exists()).toBe(false)

    // KvBlock removes redacted badge while keeping value, and localizes known strategy keys/values
    expect(wrapper.find('[data-test="kv-redacted-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="block-kv"]').text()).toContain('api_token')
    expect(wrapper.find('[data-test="block-kv"]').text()).toContain('调度策略')
    expect(wrapper.find('[data-test="block-kv"]').text()).toContain('禁止调度并排空')

    // ToolArgsBlock hides redacted rows and localizes arg keys
    const argRows = wrapper.findAll('[data-test="tool-arg-row"]')
    expect(argRows).toHaveLength(1)
    expect(argRows[0].text()).toContain('执行命令')
    expect(argRows[0].text()).toContain('systemctl restart nginx')
    expect(wrapper.find('[data-test="block-tool-args"]').text()).not.toContain('token')
    expect(wrapper.find('[data-test="tool-arg-redacted"]').exists()).toBe(false)
  })

  it('renders unified diff context/add/remove lines and hides empty args table when all args are redacted', () => {
    const blocks: GuardPreviewBlock[] = [
      {
        type: 'diff',
        before: 'line1\nold-line\nline3',
        after: 'line1\nnew-line\nline3',
      },
      {
        type: 'tool_args',
        tool_name: 'login_tool',
        tool_title: '登录工具',
        rationale: '仅包含敏感凭证',
        args: [
          { key: 'password', value: '***', redacted: true },
        ],
      },
    ]

    const wrapper = renderBlocks(blocks)

    expect(wrapper.findAll('[data-test="diff-line-context"]').map((n) => n.text())).toEqual(['line1', 'line3'])
    expect(wrapper.find('[data-test="diff-line-removed"]').text()).toContain('old-line')
    expect(wrapper.find('[data-test="diff-line-added"]').text()).toContain('new-line')

    expect(wrapper.find('[data-test="block-tool-args"]').text()).toContain('登录工具')
    expect(wrapper.find('[data-test="block-tool-args"]').text()).toContain('仅包含敏感凭证')
    expect(wrapper.find('[data-test="tool-args-toggle"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="tool-arg-row"]').exists()).toBe(false)
  })

  it('renders v1 legacy blocks and blocks javascript: and /\\ links', () => {
    const blocks: GuardPreviewBlock[] = [
      { type: 'summary', text: '旧版操作摘要' },
      { type: 'resources', kind: 'cluster', items: ['cluster-a', 'cluster-b'] },
      { type: 'dry_run', ok: true, output: 'dry run ok' },
      { type: 'risk', risk: 3, message: '可能触发重启' },
      { type: 'link', label: '恶意链接', url: 'javascript:alert(1)' },
      { type: 'link', label: '反斜杠跳转链接', url: '/\\evil.com' },
      { type: 'link', label: '安全文档', url: 'https://example.com/docs' },
    ]

    const wrapper = renderBlocks(blocks)

    expect(wrapper.find('[data-test="block-summary"]').text()).toContain('旧版操作摘要')
    expect(wrapper.find('[data-test="block-resources"]').text()).toContain('cluster-a')
    expect(wrapper.find('[data-test="block-dry_run"]').text()).toContain('dry run ok')
    expect(wrapper.find('[data-test="block-dry_run"]').text()).not.toContain('预演通过')
    expect(wrapper.find('[data-test="block-risk"]').text()).toContain('可能触发重启')

    // Unsafe javascript: and /\ URLs must NOT produce an <a> tag
    const blocked = wrapper.findAll('[data-test="legacy-link-blocked"]')
    expect(blocked).toHaveLength(2)
    expect(blocked[0].text()).toContain('恶意链接')
    expect(blocked[1].text()).toContain('反斜杠跳转链接')
    expect(wrapper.findAll('a')).toHaveLength(1)
    expect(wrapper.find('[data-test="legacy-link-anchor"]').attributes('href')).toBe('https://example.com/docs')
  })

  it('localizes composite PlanBlock strategies with parenthesized key=value params', () => {
    const blocks: GuardPreviewBlock[] = [
      { type: 'plan', strategy: 'rolling (max_unavailable=1)', steps: [{ label: 'S1' }] },
      { type: 'plan', strategy: 'rolling-batch (size=2)', steps: [{ label: 'S2' }] },
      { type: 'plan', strategy: 'rolling (max_concurrent=1, canary=False)', steps: [{ label: 'S3' }] },
      { type: 'plan', strategy: 'maintenance-window', steps: [{ label: 'S4' }] },
      { type: 'plan', strategy: 'cron: 30 2 * * *', steps: [{ label: 'S5' }] },
    ]

    const wrapper = renderBlocks(blocks)
    const plans = wrapper.findAll('[data-test="block-plan"]')
    expect(plans).toHaveLength(5)
    expect(plans[0].text()).toContain('滚动执行（最大不可用 1）')
    expect(plans[1].text()).toContain('分批滚动（每批数量 2）')
    expect(plans[2].text()).toContain('滚动执行（最大并发 1，灰度优先 否）')
    expect(plans[3].text()).toContain('维护窗口')
    expect(plans[4].text()).toContain('定时计划: 30 2 * * *')
  })
})
