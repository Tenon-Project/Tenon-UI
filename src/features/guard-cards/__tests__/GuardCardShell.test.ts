import { defineComponent, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import { describe, expect, it, vi } from 'vitest'
import GuardCardShell from '../core/GuardCardShell.vue'
import ConfirmZone from '../core/ConfirmZone.vue'
import type { GuardConfirmStrength, GuardPreviewBundle, GuardRisk } from '@/shared/api/guard'
import { createAgentCoreI18n } from '@/views/agent/testing/createAgentI18n'

function mountShell(options: {
  kindId?: string
  kindLabel?: string
  summary?: string
  risk?: GuardRisk
  preview?: GuardPreviewBundle | null
  confirmStrength?: GuardConfirmStrength | null
  confirmPhrase?: string | null
  stepUpRequired?: boolean
  cooldownRemaining?: number
}) {
  const Harness = defineComponent({
    components: { GuardCardShell, ConfirmZone },
    setup() {
      const phrase = ref('')
      const code = ref('')
      const method = ref('totp')
      const shellRef = ref<InstanceType<typeof GuardCardShell> | null>(null)
      return { phrase, code, method, shellRef, options }
    },
    template: `
      <GuardCardShell
        ref="shellRef"
        :kind-id="options.kindId"
        :kind-label="options.kindLabel"
        :summary="options.summary"
        :risk="options.risk ?? 1"
        :preview="options.preview"
        :confirm-strength="options.confirmStrength"
        :confirm-phrase="options.confirmPhrase"
        :step-up-required="options.stepUpRequired"
        :cooldown-remaining="options.cooldownRemaining ?? 0"
        @confirm="$emit('confirm')"
        @cancel="$emit('cancel')"
      >
        <template #confirm="{ mode }">
          <ConfirmZone
            v-model:phrase="phrase"
            v-model:step-up-code="code"
            v-model:step-up-method="method"
            :mode="mode"
            :confirm-strength="options.confirmStrength"
            :confirm-phrase="options.confirmPhrase"
            :step-up-required="options.stepUpRequired"
            :cooldown-remaining="options.cooldownRemaining ?? 0"
          />
        </template>
      </GuardCardShell>
    `,
  })

  return mount(Harness, {
    global: {
      plugins: [createVuetify(), createAgentCoreI18n('zh-CN')],
    },
  })
}

describe('GuardCardShell', () => {
  it('merges low-risk operations without phrase or step-up into a single step and uses scenario confirm label', async () => {
    const wrapper = mountShell({
      kindId: 'cluster.command.execute',
      risk: 1,
      confirmStrength: 'click',
      preview: {
        headline: { action: 'execute', object_kind: 'node', count: 2, object_label: 'web-cluster' },
        blocks: [
          {
            type: 'targets',
            kind: 'nodes',
            total: 2,
            items: [
              { id: 'n1', label: 'web-1', status: 'online' },
              { id: 'n2', label: 'web-2', status: 'online' },
            ],
          },
          { type: 'code', language: 'bash', code: 'uptime' },
          { type: 'impact', reversible: true, factors: [] },
        ],
      },
    })

    expect(wrapper.find('[data-test="wizard-steps"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="wizard-next-btn"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="block-targets"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="block-impact"]').exists()).toBe(true)
    const confirmBtn = wrapper.find('[data-test="guard-confirm-btn"]')
    expect(confirmBtn.exists()).toBe(true)
    expect(confirmBtn.text()).toContain('执行命令')
    await confirmBtn.trigger('click')
    expect(wrapper.emitted('confirm')).toBeTruthy()
  })

  it('enforces multi-step wizard and reading gate for high-risk collapsed targets, unlocking after expand/confirm', async () => {
    const wrapper = mountShell({
      kindId: 'cluster.file.deploy',
      risk: 3,
      confirmStrength: 'type_phrase',
      confirmPhrase: 'DEPLOY-PROD',
      preview: {
        headline: { action: 'deploy', object_kind: 'node', count: 8, object_label: 'prod' },
        blocks: [
          {
            type: 'files',
            items: [{ name: 'app.tar.gz', size: 4096, overwrite: true }],
          },
          {
            type: 'targets',
            kind: 'nodes',
            total: 8,
            items: Array.from({ length: 8 }, (_, idx) => ({
              id: `node-${idx}`,
              label: `prod-${idx}`,
              status: 'online',
            })),
          },
          {
            type: 'impact',
            reversible: false,
            factors: [{ label_key: 'guard.kindLabels.cluster.file.deploy', risk: 3 }],
          },
        ],
      },
    })

    await flushPromises()

    // Step 1: files + targets (collapsed > 6 items -> reading gate locks Next)
    expect(wrapper.findAll('[data-test="wizard-step"]')).toHaveLength(3)
    const nextBtn = wrapper.find('[data-test="wizard-next-btn"]')
    expect(nextBtn.exists()).toBe(true)
    expect(nextBtn.attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-test="reading-gate"]').exists()).toBe(true)

    // Unlock reading gate
    await wrapper.find('[data-test="reading-gate-confirm"]').trigger('click')
    await flushPromises()
    expect(nextBtn.attributes('disabled')).toBeUndefined()

    // Step 2: impact
    await nextBtn.trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="block-impact"]').exists()).toBe(true)

    // Step 3: confirm & phrase copy
    await wrapper.find('[data-test="wizard-next-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="confirm-phrase-prompt"]').text()).toContain('要确认，请在下方输入 DEPLOY-PROD')
    expect(wrapper.find('[data-test="guard-confirm-btn"]').text()).toContain('开始分发')
  })

  it('copies confirm phrase and disables submit during cooldown', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const wrapper = mountShell({
      kindId: 'agent.tool.call',
      risk: 2,
      confirmStrength: 'type_phrase',
      confirmPhrase: 'ALLOW-TOOL',
      cooldownRemaining: 5,
      preview: {
        blocks: [
          {
            type: 'tool_args',
            tool_name: 'restart_service',
            args: [{ key: 'service', value: 'nginx' }],
          },
        ],
      },
    })

    await flushPromises()
    // Advance from tool_args step to confirm step (risk 2 -> no reading gate lock)
    await wrapper.find('[data-test="wizard-next-btn"]').trigger('click')
    await flushPromises()

    await wrapper.find('[data-test="copy-confirm-phrase"]').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('ALLOW-TOOL')

    expect(wrapper.find('[data-test="cooldown-alert"]').text()).toContain('5')
    const confirmBtn = wrapper.find('[data-test="guard-confirm-btn"]')
    expect(confirmBtn.text()).toContain('允许执行')
    expect(confirmBtn.attributes('disabled')).toBeDefined()
  })

  it('displays offline node count in header scale summary when targets include offline nodes', () => {
    const wrapper = mountShell({
      kindId: 'cluster.command.execute',
      risk: 1,
      confirmStrength: 'click',
      preview: {
        headline: { action: 'execute', object_kind: 'node', count: 3, object_label: 'web-cluster' },
        blocks: [
          {
            type: 'targets',
            kind: 'nodes',
            total: 3,
            items: [
              { id: 'n1', label: 'web-1', status: 'online' },
              { id: 'n2', label: 'web-2', status: 'offline' },
              { id: 'n3', label: 'web-3', status: 'online' },
            ],
          },
        ],
      },
    })

    expect(wrapper.find('[data-test="guard-scale-summary"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="targets-total"]').text()).toBe('共 3 个目标 · 1 离线')
    expect(wrapper.find('[data-test="guard-risk-bar"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="guard-kind-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="risk-meter-label"]').exists()).toBe(false)
  })

  it('splits phrase confirmation and step-up verification into two separate steps with verification last', async () => {
    const wrapper = mountShell({
      kindId: 'cluster.command.execute',
      risk: 4,
      confirmStrength: 'type_phrase',
      confirmPhrase: 'EXEC-PROD',
      stepUpRequired: true,
      preview: {
        blocks: [
          { type: 'code', language: 'bash', code: 'systemctl restart nginx' },
        ],
      },
    })

    await flushPromises()

    const stepLabels = wrapper.findAll('[data-test="wizard-step"]').map((el) => el.text())
    expect(stepLabels).toHaveLength(3)
    expect(stepLabels[1]).toContain('操作确认')
    expect(stepLabels[2]).toContain('身份验证')

    // Step 1 -> Step 2 (confirm_phrase)
    await wrapper.find('[data-test="wizard-next-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="confirm-phrase-box"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="confirm-step-up-box"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="wizard-next-btn"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="guard-confirm-btn"]').exists()).toBe(false)
    expect(wrapper.findComponent(GuardCardShell).vm.isConfirmReady).toBe(false)

    // Step 2 -> Step 3 (verify_step_up, final step)
    await wrapper.find('[data-test="wizard-next-btn"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-test="confirm-phrase-box"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="confirm-step-up-box"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="wizard-next-btn"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="guard-confirm-btn"]').exists()).toBe(true)
    expect(wrapper.findComponent(GuardCardShell).vm.isConfirmReady).toBe(true)
  })
})
