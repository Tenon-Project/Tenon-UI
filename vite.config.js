// Plugins
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import vuetify, {transformAssetUrls} from 'vite-plugin-vuetify'
import ViteFonts from 'unplugin-fonts/vite'

// Utilities
import {defineConfig} from 'vite'
import {fileURLToPath, URL} from 'node:url'
import {developmentProxyTargets} from './scripts/development-proxy-target.mjs'
import {developmentFileRoots} from './scripts/development-file-roots.mjs'
import {pluginAliases} from './scripts/plugin-paths.mjs'

const developmentTargets = developmentProxyTargets(process.env.VITE_API_PROXY_TARGET)
const minioProxyTarget = process.env.VITE_MINIO_PROXY_TARGET || 'http://127.0.0.1:9000'
// 插件前端使用 X-S3-Presigned-Host（与生产 nginx 一致），X-Minio 为旧前缀兼容。
const s3SignedHostHeaders = ['x-s3-presigned-host', 'x-minio-presigned-host']
const frontendRoot = fileURLToPath(new URL('.', import.meta.url))
const pluginsRoot = fileURLToPath(new URL('../plugins', import.meta.url))
// 内置插件根：分组家族子模块挂在 src/plugins/<组>/<插件>/，平铺插件在
// src/plugins/<插件>/；与 include 通配同口径，fs.allow 必须覆盖两条根。
const builtinPluginsRoot = fileURLToPath(new URL('../src/plugins', import.meta.url))

function firstHeaderValue(value) {
  if (Array.isArray(value)) return value[0]
  return value
}

/**
 * 预签名 S3 下载的同源代理配置。
 *
 * 插件前端把绝对预签名 URL 改写为 `/s3/...`（生产 nginx 使用同一前缀），
 * 并携带原始签名 Host 头；开发服务器必须同样还原 Host 才能通过签名校验。
 *
 * @param prefix 代理路径前缀。
 * @returns Vite 代理配置。
 */
function s3Proxy(prefix) {
  return {
    target: minioProxyTarget,
    changeOrigin: true,
    rewrite: (path) => path.replace(new RegExp('^' + prefix), ''),
    configure: (proxy) => {
      proxy.on('proxyReq', (proxyReq, req) => {
        const signedHost = s3SignedHostHeaders
          .map((name) => firstHeaderValue(req.headers[name]))
          .find(Boolean)
        if (signedHost) proxyReq.setHeader('Host', signedHost)
        s3SignedHostHeaders.forEach((name) => proxyReq.removeHeader(name))
        proxyReq.removeHeader('authorization')
      })
    },
  }
}

/**
 * monaco-worker-manager 仍按旧式 `monaco-editor/esm/vs/...` 引用 monaco 的
 * worker 入口，而 monaco-editor 0.57 的 exports 只暴露去掉 `esm/vs` 的路径。
 * 这里在解析阶段改写这一个说明符，避免用前缀 alias 造成 `esm/vs/esm/vs` 重复。
 *
 * @returns Vite 插件对象。
 */
function rewriteLegacyMonacoWorkerSpecifier() {
  const legacyPrefix = 'monaco-editor/esm/vs/'
  const replacementPrefix = 'monaco-editor/'
  return {
    name: 'tenon:rewrite-legacy-monaco-worker',
    enforce: 'pre',
    /**
     * 改写旧式前缀说明符。
     *
     * @param source 原始说明符。
     * @returns 改写后的说明符或 null（表示不处理）。
     */
    resolveId(source) {
      if (!source.startsWith(legacyPrefix)) return null
      return this.resolve(`${replacementPrefix}${source.slice(legacyPrefix.length)}`, undefined, { skipSelf: true })
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  test: {
    globals: true,
    environment: 'happy-dom',
    setupFiles: ['./src/tests/setup.ts'],
    include: [
      'src/**/*.{test,spec}.{js,ts}',
      'tests/unit/**/*.{test,spec}.{js,ts}',
      '../plugins/*/tests/frontend_vitest/**/*.{test,spec}.{js,ts}',
      '../plugins/*/tests/security/**/*.{test,spec}.{js,ts}',
      // 内置插件根：分组家族以子模块挂在 src/plugins/<组>/<插件>/，平铺插件在
      // src/plugins/<插件>/；插件重组后两条根都必须被测试发现覆盖。
      '../src/plugins/**/tests/frontend_vitest/**/*.{test,spec}.{js,ts}',
      '../src/plugins/**/tests/*/frontend_vitest/**/*.{test,spec}.{js,ts}',
      '../src/plugins/**/tests/security/**/*.{test,spec}.{js,ts}',
      'tests/security/plugin-page-resolver.spec.ts',
      'tests/security/agent-generative-ui-vitest.spec.ts',
      'tests/security/agent-message-rendering-vitest.spec.ts',
      'tests/security/agent-attachment-scope-vitest.spec.ts',
      'tests/security/agent-settings-navigation.test.ts',
      'tests/security/state-illustration.test.ts',
      'tests/security/agent-share-credential.test.ts',
      'tests/security/plugin-page-query-lifecycle.spec.ts',
      'tests/security/plugin-page-navigation.spec.ts',
      'tests/security/plugin-presigned-upload.spec.ts',
      'tests/security/dashboard-visible-layout.spec.ts',
      'tests/security/sheet-controls.spec.ts',
      'tests/security/plugin-stream-lifecycle.spec.ts',
      'tests/security/plugin-slot-cross-tenant.spec.ts',
      'tests/security/token-storage-vitest.spec.ts',
      'tests/security/setting-challenge.test.ts',
      'tests/security/message-session-vitest.spec.ts',
      'tests/security/development-proxy-target.spec.ts',
      'tests/security/development-file-roots.spec.ts',
      'tests/security/plugin-paths.spec.ts',
      'tests/security/guard-plugin-frame.test.ts',
      'tests/security/node-live-usage-frame.test.ts',
      'tests/security/pluginGateway.test.ts',
    ],
    css: true,
    server: {
      deps: {
        // monaco-worker-manager 仍按旧式 monaco-editor/esm/vs 前缀引用，
        // 若被外置则改用 Node 原生解析，会命中 0.57 的 exports 映射得到
        // esm/vs/esm/vs 的错误路径，因此这些包必须内联。
        inline: [/vuetify/, /monaco-editor/, /monaco-yaml/, /monaco-worker-manager/, /@assistant-ui/],
      },
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,vue}'],
      exclude: ['src/tests/**', 'src/**/*.d.ts', 'src/i18n/locales/**'],
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        api: 'modern-compiler',
        quietDeps: true,
      },
    },
  },
  plugins: [
    pluginAliases([pluginsRoot, builtinPluginsRoot]),
    tailwindcss(),
    rewriteLegacyMonacoWorkerSpecifier(),
    vue({
      template: {transformAssetUrls}
    }),
    // https://github.com/vuetifyjs/vuetify-loader/tree/master/packages/vite-plugin#readme
    vuetify({
      autoImport: true,
      styles: {
        configFile: 'src/styles/settings.scss',
      },
    }),
    ViteFonts({
      google: {
        families: [{
          name: 'Roboto',
          styles: 'wght@100;300;400;500;700;900',
        }],
      },
    }),
  ],
  define: {'process.env': {}},
  optimizeDeps: {
    include: [
      // monaco-yaml's dev worker imports this CommonJS dependency directly;
      // prebundle it as ESM rather than executing raw module.exports in a Worker.
      'path-browserify',
      // 图表按需入口集中预构建，避免首次进入监控/大屏/仪表盘时因 ECharts
      // 子入口被发现而触发整页重载。
      'echarts/core',
      'echarts/charts',
      'echarts/components',
      'echarts/renderers',
      // 路由组件会由 vuetify-loader 注入多个深层组件入口。一次性预构建这些
      // 入口，避免登录跳转或首次切换工作区时因新依赖被发现而整页重载。
      'vuetify/components/VAlert',
      'vuetify/components/VApp',
      'vuetify/components/VAppBar',
      'vuetify/components/VAutocomplete',
      'vuetify/components/VAvatar',
      'vuetify/components/VBadge',
      'vuetify/components/VBtn',
      'vuetify/components/VBtnToggle',
      'vuetify/components/VCard',
      'vuetify/components/VCheckbox',
      'vuetify/components/VChip',
      'vuetify/components/VChipGroup',
      'vuetify/components/VCombobox',
      'vuetify/components/VDataTable',
      'vuetify/components/VDialog',
      'vuetify/components/VDivider',
      'vuetify/components/VEmptyState',
      'vuetify/components/VExpansionPanel',
      'vuetify/components/VFileInput',
      'vuetify/components/VForm',
      'vuetify/components/VGrid',
      'vuetify/components/VIcon',
      'vuetify/components/VList',
      'vuetify/components/VMain',
      'vuetify/components/VMenu',
      'vuetify/components/VNavigationDrawer',
      'vuetify/components/VOtpInput',
      'vuetify/components/VOverlay',
      'vuetify/components/VPagination',
      'vuetify/components/VProgressCircular',
      'vuetify/components/VProgressLinear',
      'vuetify/components/VSelect',
      'vuetify/components/VSheet',
      'vuetify/components/VSkeletonLoader',
      'vuetify/components/VSlider',
      'vuetify/components/VSnackbar',
      'vuetify/components/VSwitch',
      'vuetify/components/VTable',
      'vuetify/components/VTabs',
      'vuetify/components/VTextField',
      'vuetify/components/VTextarea',
      'vuetify/components/VTimePicker',
      'vuetify/components/VToolbar',
      'vuetify/components/VTooltip',
      'vuetify/components/VTreeview',
      'vuetify/components/VWindow',
    ],
  },
  resolve: {
    dedupe: [
      '@vue/test-utils',
      'axios',
      'pinia',
      'vue',
      'vue-i18n',
      'vue-router',
      'vue3-sfc-loader',
      'vuetify',
    ],
    alias: {
      '@plugin-sdk': fileURLToPath(new URL('./src/shared/plugin-sdk/plugin-sdk.ts', import.meta.url)),
      '@plugin-test-paths': fileURLToPath(new URL('./scripts/plugin-paths.mjs', import.meta.url)),
      '@assistant-ui/tap/react-shim/compiler-runtime': fileURLToPath(new URL('./node_modules/@assistant-ui/tap/dist/standalone-shim/compiler-runtime.js', import.meta.url)),
      '@assistant-ui/tap/react-shim': fileURLToPath(new URL('./node_modules/@assistant-ui/tap/dist/standalone-shim/index.js', import.meta.url)),
      'react/compiler-runtime': fileURLToPath(new URL('./node_modules/@assistant-ui/tap/dist/standalone-shim/compiler-runtime.js', import.meta.url)),
      'react': fileURLToPath(new URL('./node_modules/@assistant-ui/tap/dist/standalone-shim/index.js', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@tenon/plugin-sdk': fileURLToPath(new URL('./src/shared/plugin-sdk/plugin-sdk.ts', import.meta.url)),
      '@tenon/plugin-ui': fileURLToPath(new URL('./src/shared/plugin-sdk/plugin-ui.ts', import.meta.url)),
      // 精简入口需要直接引用 monaco 的内部 contrib 模块（exports 未导出）。
      '@monaco-internal': fileURLToPath(new URL('./node_modules/monaco-editor/esm/vs', import.meta.url)),
      // 插件 SFC 位于前端根目录外时，bare import 仍应解析到宿主前端依赖。
      'vue': fileURLToPath(new URL('./node_modules/vue/dist/vue.runtime.esm-bundler.js', import.meta.url)),
      'vue-i18n': fileURLToPath(new URL('./node_modules/vue-i18n/dist/vue-i18n.mjs', import.meta.url)),
      'vue-router': fileURLToPath(new URL('./node_modules/vue-router/dist/vue-router.mjs', import.meta.url)),
      '@vuetify-components': fileURLToPath(new URL('./node_modules/vuetify/lib/components/index.js', import.meta.url)),
      // 插件 SFC 通过 /@fs 加载时，Vuetify 自动导入子路径需要固定到宿主依赖。
      'vuetify/components/VAlert': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VAlert/index.js', import.meta.url)),
      'vuetify/components/VAutocomplete': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VAutocomplete/index.js', import.meta.url)),
      'vuetify/components/VBtn': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VBtn/index.js', import.meta.url)),
      'vuetify/components/VBtnToggle': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VBtnToggle/index.js', import.meta.url)),
      'vuetify/components/VCard': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VCard/index.js', import.meta.url)),
      'vuetify/components/VCheckbox': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VCheckbox/index.js', import.meta.url)),
      'vuetify/components/VDialog': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VDialog/index.js', import.meta.url)),
      'vuetify/components/VDivider': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VDivider/index.js', import.meta.url)),
      'vuetify/components/VFileInput': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VFileInput/index.js', import.meta.url)),
      'vuetify/components/VGrid': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VGrid/index.js', import.meta.url)),
      'vuetify/components/VIcon': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VIcon/index.js', import.meta.url)),
      'vuetify/components/VProgressLinear': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VProgressLinear/index.js', import.meta.url)),
      'vuetify/components/VSelect': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VSelect/index.js', import.meta.url)),
      'vuetify/components/VTextarea': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VTextarea/index.js', import.meta.url)),
      'vuetify/components/VTextField': fileURLToPath(new URL('./node_modules/vuetify/lib/components/VTextField/index.js', import.meta.url)),
    },
    extensions: [
      '.ts',
      '.tsx',
      '.vue',
      '.mjs',
      '.js',
      '.jsx',
      '.json',
    ],
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    fs: {
      allow: developmentFileRoots(frontendRoot, pluginsRoot, builtinPluginsRoot),
    },
    proxy: {
      '/api': {
        target: developmentTargets.api,
        changeOrigin: true, // 允许跨域
        ws: true,  // 允许 websocket 代理，插件 WS 走 /api 路径
      },
      '/ws': {
        target: developmentTargets.websocket,
        changeOrigin: true,
        ws: true,
      },
      '/remote-desktop': {
        target: 'http://127.0.0.1:8088',
        changeOrigin: true,
        ws: true,
        rewrite: (path) => path.replace(/^\/remote-desktop/, ''),
      },
      '/s3': s3Proxy('/s3'),
      '/minio': s3Proxy('/minio')
    },
  }
  ,
  build: {
    // 交给 Vite / Rolldown 默认拆包，避免手工拆 vendor chunk 时把 Vuetify
    // 的交叉依赖切成循环引用，导致生产包里出现运行时 `is not a function`。
    chunkSizeWarningLimit: 2000,
  },
  worker: {
    // Monaco 的语言服务 worker 是 ESM 模块，必须用 module worker 加载。
    format: 'es',
    plugins: () => [rewriteLegacyMonacoWorkerSpecifier()],
  },
})
