/**
 * 判断两个 UUID 是否指向同一个实体。
 *
 * 地址栏里的节点 UUID 允许带连字符、不带连字符或大小写不同的写法，接口在校验时
 * 都会接受，但响应里返回的始终是标准的小写形式。直接比较字符串会把这些写法
 * 误判成不同节点，因此比较前统一去掉连字符并忽略大小写。
 *
 * @param left 待比较的 UUID
 * @param right 待比较的 UUID
 * @returns 两者都是非空字符串且规范化后相同返回 true
 */
export function isSameUuid(left: unknown, right: unknown): boolean {
  const normalizeUuid = (value: unknown): string => (
    typeof value === 'string' ? value.replace(/-/g, '').toLowerCase() : ''
  )
  const normalizedLeft = normalizeUuid(left)
  return normalizedLeft !== '' && normalizedLeft === normalizeUuid(right)
}
