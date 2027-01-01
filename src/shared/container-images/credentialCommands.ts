import type { PullSession } from './types'

function shellQuote(value: string) {
  return `'${value.replaceAll("'", "'\\''")}'`
}

export function buildRegistryLoginCommand(session: Pick<PullSession, 'registry_host' | 'username' | 'password'>) {
  if (!session.registry_host || !session.username || !session.password) return ''
  // 仅供用户主动复制的短期凭证命令；不把密码作为 Docker CLI 参数传递。
  return `printf '%s\\n' ${shellQuote(session.password)} | docker login ${shellQuote(session.registry_host)} -u ${shellQuote(session.username)} --password-stdin`
}
