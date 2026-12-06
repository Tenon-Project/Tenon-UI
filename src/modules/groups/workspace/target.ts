export type ClusterGroupQuery = Record<string, unknown>

export function clusterGroupIdFromQuery(query: ClusterGroupQuery): number | null {
  const raw = Array.isArray(query.group_id) ? query.group_id[0] : query.group_id
  if (typeof raw !== 'string' && typeof raw !== 'number') return null
  const text = String(raw)
  if (!/^[1-9][0-9]*$/.test(text)) return null
  const id = Number(text)
  return Number.isSafeInteger(id) ? id : null
}

export function selectWorkspaceGroup(
  options: ReadonlyArray<{ value: unknown }>,
  requested: number | null,
  current: number | null,
): number | null {
  const visible = options
    .map(option => Number(option.value))
    .filter(id => Number.isSafeInteger(id) && id > 0)
  if (requested && visible.includes(requested)) return requested
  if (current && visible.includes(current)) return current
  return visible[0] ?? null
}

export function clusterWorkspaceQuery(
  groupId: number | null,
  featureQuery: Record<string, string | number | null | undefined> = {},
): Record<string, string> {
  const query: Record<string, string> = {}
  if (groupId) query.group_id = String(groupId)
  for (const [key, value] of Object.entries(featureQuery)) {
    if (value !== null && value !== undefined && String(value) !== '') query[key] = String(value)
  }
  return query
}
