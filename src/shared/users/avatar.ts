export interface GeneratedAvatarStyle {
  backgroundImage: string
  backgroundColor?: string
}

const AVATAR_COLORS = [
  '#2563eb',
  '#059669',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#d97706',
  '#4f46e5',
  '#be185d',
]

/** 根据用户名生成稳定哈希，用于默认头像颜色和网格。 */
export function hashAvatarSeed(seed: string | number | null | undefined): number {
  const source = String(seed ?? 'tenon-user')
  let hash = 2166136261
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** 统一头像 seed 的来源字段；兼容宿主 store 的 userName/realName 别名与插件身份快照字段。 */
export interface AvatarSeedSource {
  username?: string | number | null
  userName?: string | number | null
  realName?: string | number | null
  real_name?: string | number | null
  email?: string | number | null
  id?: number | string | null
}

/**
 * 统一头像 seed 解析规则：username 优先（唯一且稳定），其次真实姓名、邮箱、内部 ID。
 * 顶栏、资料页、列表与插件身份组件必须经由本函数取 seed，保证同一用户在各处头像一致。
 */
export function resolveAvatarSeed(source: AvatarSeedSource): string {
  const pick = (value: string | number | null | undefined): string =>
    typeof value === 'number' && Number.isFinite(value) ? String(value) : String(value ?? '').trim()
  const idPick = (value: number | string | null | undefined): string =>
    typeof value === 'number' ? (Number.isFinite(value) && value > 0 ? String(value) : '') : pick(value)
  return (
    pick(source.username)
    || pick(source.userName)
    || pick(source.realName)
    || pick(source.real_name)
    || pick(source.email)
    || idPick(source.id)
    || 'tenon-user'
  )
}

/** 只接受浏览器可直接展示的头像地址，数据库 hash 会回退到生成头像。 */
export function normalizeAvatarImage(source: string | null | undefined): string {
  const value = String(source ?? '').trim()
  if (!value) return ''
  if (
    value.startsWith('http://')
    || value.startsWith('https://')
    || value.startsWith('data:image/')
    || value.startsWith('blob:')
    || value.startsWith('/')
  ) {
    return value
  }
  return ''
}

/** 生成 GitHub 风格的白底对称 identicon，保证浅色方块头像在不同背景下都有足够对比度。 */
export function generatedAvatarDataUrl(seed: string | number | null | undefined, size = 420): string {
  const hash = hashAvatarSeed(seed)
  const foreground = AVATAR_COLORS[hash % AVATAR_COLORS.length]
  const viewBoxSize = 420
  const cell = 70
  const padding = 35
  const activeCells: string[] = []

  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const bitIndex = row * 3 + col
      const bit = (hash >>> bitIndex) & 1
      if (!bit) continue
      const mirroredCol = 4 - col
      const x = padding + col * cell
      const y = padding + row * cell
      activeCells.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}"/>`)
      if (mirroredCol !== col) {
        activeCells.push(`<rect x="${padding + mirroredCol * cell}" y="${y}" width="${cell}" height="${cell}"/>`)
      }
    }
  }

  if (activeCells.length === 0) {
    activeCells.push(`<rect x="${padding + 2 * cell}" y="${padding + 2 * cell}" width="${cell}" height="${cell}"/>`)
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}">`,
    `<rect width="${viewBoxSize}" height="${viewBoxSize}" fill="#fff"/>`,
    `<g fill="${foreground}">${activeCells.join('')}</g>`,
    '</svg>',
  ].join('')
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

/** 返回头像图片地址；没有上传头像时生成稳定默认头像。 */
export function resolveAvatarImage(seed: string | number | null | undefined, source?: string | null): string {
  return normalizeAvatarImage(source) || generatedAvatarDataUrl(seed)
}

/** 返回可直接绑定到背景图的头像样式。 */
export function generatedAvatarStyle(seed: string | number | null | undefined, source?: string | null): GeneratedAvatarStyle {
  const image = resolveAvatarImage(seed, source)
  return {
    backgroundImage: `url("${image}")`,
    backgroundColor: '#fff',
  }
}
