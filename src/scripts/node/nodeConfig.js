// 兼容 Vite 当前仍然请求的运行时入口，真正的实现保留在 nodeConfig.ts 中。
export * from './nodeConfig.ts'

import nodeConfig from './nodeConfig.ts'

export default nodeConfig
