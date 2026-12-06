export function developmentProxyTargets(value = 'http://127.0.0.1:8000') {
  const target = new URL(value)
  if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || target.search || target.hash || target.pathname !== '/') {
    throw new Error('Invalid development API proxy target')
  }
  const api = target.origin
  target.protocol = target.protocol === 'https:' ? 'wss:' : 'ws:'
  return { api, websocket: target.origin }
}
