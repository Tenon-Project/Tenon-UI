type NodeControlRouteLike = {
  hash?: string
  params?: Record<string, unknown>
  query?: Record<string, unknown>
}

const readSingleValue = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return ''
}

export const resolveNodeControlNodeUuid = (route: NodeControlRouteLike): string => {
  const hashUuid = (route.hash || '').replace(/^#/, '')
  if (hashUuid) return hashUuid

  const routeUuid = readSingleValue(route.params?.uuid)
  if (routeUuid) return routeUuid

  return readSingleValue(route.query?.uuid)
}
