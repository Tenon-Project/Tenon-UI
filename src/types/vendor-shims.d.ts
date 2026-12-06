declare module 'vue3-eventbus' {
  const bus: any
  export default bus
}

declare module 'guacamole-common-js' {
  const guacamole: any
  export default guacamole
}

declare module 'qrcode' {
  const qrcode: any
  export default qrcode
}

declare module 'spark-md5' {
  const SparkMD5: any
  export default SparkMD5
}

declare module 'crypto-js' {
  namespace CryptoJS {
    namespace lib {
      type WordArray = any
    }
  }
  const CryptoJS: any
  export default CryptoJS
}

declare module 'vue3-sfc-loader' {
  export const loadModule: any
  export const vueVersion: string
}

declare module 'file-saver' {
  export function saveAs(data: Blob | string, filename?: string, options?: Record<string, unknown>): void
}

// monaco-editor 的 exports 映射把子路径指向 esm/vs/*.js，但包内只提供
// 聚合的 monaco.d.ts，子路径本身没有对应声明文件，这里显式补上。
declare module 'monaco-editor/editor/editor.main' {
  export * from 'monaco-editor'
}

declare module 'monaco-editor/language/json/monaco.contribution' {
  /** JSON 语言服务的诊断配置入口。 */
  export const jsonDefaults: {
    setDiagnosticsOptions(options: {
      validate?: boolean
      allowComments?: boolean
      enableSchemaRequest?: boolean
      schemas?: { uri: string; fileMatch?: string[]; schema?: unknown }[]
      [key: string]: unknown
    }): void
  }
}

// 精简入口直接引用 monaco 的内部 contrib 模块，这些模块只做副作用注册，
// 不需要类型声明。这里统一声明为无类型的副作用模块。
declare module '@monaco-internal/*'
