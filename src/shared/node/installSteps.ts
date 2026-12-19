/**
 * 节点远程安装状态与步骤格式化共享工具，供 InstallProgressPanel 与 nodeInstallManager 共用。
 */

export type NodeInstallStatusKey = 'pending' | 'running' | 'success' | 'failed' | 'canceled' | 'waiting_online' | 'waiting_sudo_password'

export function normalizeInstallStatus(status: number | string | undefined): NodeInstallStatusKey {
  const num = Number(status)
  const map: Record<number, NodeInstallStatusKey> = {
    1: 'pending',
    2: 'running',
    3: 'success',
    4: 'failed',
    5: 'canceled',
    6: 'waiting_online',
    7: 'waiting_sudo_password',
  }
  if (map[num]) return map[num]
  const raw = String(status || 'pending')
  if (['pending', 'running', 'success', 'failed', 'canceled', 'waiting_online', 'waiting_sudo_password'].includes(raw)) {
    return raw as NodeInstallStatusKey
  }
  return 'pending'
}

export function installStatusColor(status: number | string | undefined): string {
  switch (normalizeInstallStatus(status)) {
    case 'success':
      return 'success'
    case 'failed':
      return 'error'
    case 'canceled':
      return 'grey'
    case 'waiting_online':
      return 'info'
    case 'waiting_sudo_password':
      return 'warning'
    default:
      return 'primary'
  }
}

export function installStatusIcon(status: number | string | undefined): string {
  switch (normalizeInstallStatus(status)) {
    case 'success':
      return 'mdi-check-circle-outline'
    case 'failed':
      return 'mdi-alert-circle-outline'
    case 'canceled':
      return 'mdi-cancel'
    case 'waiting_online':
      return 'mdi-clock-outline'
    case 'waiting_sudo_password':
      return 'mdi-key-variant'
    default:
      return ''
  }
}

export function isInstallRunningStatus(status: number | string | undefined): boolean {
  return ['pending', 'running', 'waiting_online', 'waiting_sudo_password'].includes(normalizeInstallStatus(status))
}

export function formatInstallStepLabel(
  rawStep: string | undefined,
  t: (key: string) => string,
  te?: (key: string) => boolean,
): string {
  const step = String(rawStep || '').trim()
  if (!step) return '--'
  // 后端 put_text 步骤现为定长 token（不再拼远程路径，规避 varchar(64) 溢出）；
  // 旧任务日志仍可能携带 `put_text:<path>`，两种形状都映射到同一标签。
  if (step === 'put_text' || step.startsWith('put_text:')) {
    return t('node.control.install.wizard.stepLabels.put_text')
  }
  const key = `node.control.install.wizard.stepLabels.${step}`
  if (!te || te(key)) {
    return t(key)
  }
  return step
}

export function formatInstallLogTime(raw?: string | null): string {
  if (!raw) return ''
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return ''
  const hh = String(date.getHours()).padStart(2, '0')
  const mm = String(date.getMinutes()).padStart(2, '0')
  const ss = String(date.getSeconds()).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

export function isUntrustedHostKeyError(errorMessage?: string | null): boolean {
  const text = String(errorMessage || '').toLowerCase()
  return text.includes('host key is not trusted') || text.includes('host key verification failed')
}
