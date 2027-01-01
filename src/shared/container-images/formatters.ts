import { getApiMessage } from '@/scripts/utils/apiMessage'
import { buildRegistryLoginCommand } from './credentialCommands'
import type {
  ContainerImage,
  ContainerImageTask,
  I18nParams,
  PullSession,
  StsCredentialPayload,
} from './types'

type TranslateFn = (key: string, params?: I18nParams) => string

export function statusColor(status: string) {
  if (status === 'ready') return 'success'
  if (status === 'disabled') return 'grey'
  return 'warning'
}

export function sourceColor(source: string) {
  if (source === 'public_pull') return 'primary'
  if (source === 'docker_push') return 'info'
  if (source === 'docker_build') return 'info'
  return 'default'
}

export function taskStatusColor(status?: string) {
  if (status === 'success') return 'success'
  if (status === 'failed') return 'error'
  if (status === 'running') return 'info'
  if (status === 'canceled') return 'grey'
  return 'warning'
}

export function vulnerabilitySeverityColor(severity?: string) {
  const normalized = String(severity || '').toLowerCase()
  if (normalized === 'critical') return 'error'
  if (normalized === 'high') return 'deep-orange'
  if (normalized === 'medium') return 'warning'
  if (normalized === 'low') return 'info'
  return 'grey'
}

export function taskProgressText(task: ContainerImageTask, t: TranslateFn) {
  const progress = task.progress || {}
  return progress.stageKey ? t(progress.stageKey, progress.stageParams || {}) : (progress.stage || '-')
}

export function taskErrorText(task: ContainerImageTask | null | undefined, fallback = 'api.containerImage.importFailed') {
  if (!task) return ''
  if (task.errorKey) {
    return getApiMessage({ msgKey: task.errorKey, msgParams: task.errorParams || {}, msg: task.error_message }, fallback)
  }
  return task.error_message || ''
}

export function localizedDescription(image: Pick<ContainerImage, 'description' | 'descriptionKey' | 'descriptionParams'> | null | undefined, t: TranslateFn) {
  if (!image) return ''
  if (image.descriptionKey) return t(image.descriptionKey, image.descriptionParams || {})
  return image.description || ''
}

export function buildPullCredentialCommands(session: PullSession) {
  const commands: string[] = []
  if (session.registry_host && session.username && session.password) {
    commands.push(buildRegistryLoginCommand(session))
  }
  if (session.image) {
    commands.push(`docker pull ${session.image}`)
  }
  return commands.join('\n')
}

export function buildStsCredentialText(payload: StsCredentialPayload) {
  const credentials = payload.credentials || {}
  return [
    `# endpoint=${payload.endpoint || ''}`,
    `# bucket=${payload.bucket || ''}`,
    `# prefix=${payload.prefix || ''}`,
    `# mode=${payload.mode || ''}`,
    `# expires=${payload.expires || ''}`,
    `export AWS_ACCESS_KEY_ID=${credentials.access_key || ''}`,
    `export AWS_SECRET_ACCESS_KEY=${credentials.secret_key || ''}`,
    `export AWS_SESSION_TOKEN=${credentials.session_token || ''}`,
  ].join('\n')
}
