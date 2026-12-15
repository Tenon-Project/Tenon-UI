/**
 * Tenon 统一动效常量（与 src/styles/motion.scss 保持单一语义来源）
 * 风格定位：Apple HIG 简约优雅——平滑快响应、细腻收尾、零多余过冲、不喧宾夺主。
 */

export const MOTION_EASING = {
  /** 微交互与状态切换 */
  standard: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
  /** 入场主曲线（平滑减速，柔和收尾） */
  enter: 'cubic-bezier(0.22, 1, 0.36, 1)',
  /** 退场主曲线（干净利落收尾） */
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  /** Anime.js v4 对应的 easing 名称 */
  animeEnter: 'outQuart',
  animeExit: 'inCubic',
  animeStandard: 'outCubic',
} as const

export const MOTION_DURATION = {
  /** 按钮按压 / 开关 / hover */
  micro: 110,
  /** Tooltip / Chip / 下拉浮层 */
  short: 160,
  /** 退场（140-160ms） */
  exit: 150,
  /** 入场（240-280ms） */
  enter: 260,
  /** 表单校验失败轻量水平微摇 */
  shake: 220,
  /** 减弱动效模式下保留的轻柔 opacity 淡变 */
  reducedFade: 110,
  /** 路由慢切换显示 SystemLoadingPage 的防闪烁延迟 */
  routeLoadingDelay: 400,
  /** 骨架屏安静扫光周期 */
  shimmer: 1600,
  /** 大屏数字平滑过渡 */
  numberRoll: 480,
} as const

export const MOTION_DISTANCE = {
  xs: 4,
  sm: 6,
  md: 8,
  shakeX: 4,
} as const

export const MOTION_STAGGER = {
  /** 仅首次卡片网格（Dashboard / Plugins / Screen）使用的轻顺次步长 */
  step: 18,
  /** 最大参与顺次延迟的卡片数量 */
  maxItems: 8,
  /** 总 stagger 延迟封顶（ms） */
  cap: 120,
} as const

export const MOTION_SCALE = {
  press: 0.98,
  surface: 0.985,
} as const
