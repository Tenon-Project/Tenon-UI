# Tenon-UI

**Tenon** 服务器集群管理系统的 Web 控制台，基于 Vue 3、TypeScript、Vuetify 3 与 Vite 构建。

> 源自开源项目 [ServerManager-UI](https://github.com/infinite-superstring/ServerManager-UI)，沿用原仓库 GPL-3.0 协议。本仓库通常作为 git 子模块挂载在 [Tenon](https://github.com/skyfsj/Tenon) 主仓的 `web_develop/` 目录下。

## 技术与模块概览

- **界面与主题**：Material Design 3 蓝图（Vuetify 3）+ Tailwind CSS，支持浅色 / 深色模式与多语言（简体中文、繁体中文、English、日本語）。
- **模块化路由**：业务按领域拆分在 `src/modules/` 下，每个模块通过本地 `manifest.ts` 声明路由与菜单，由 `src/app/` 统一聚合。
- **插件前端运行时**：通过 `vue3-sfc-loader` 动态加载宿主与第三方插件页面，对外暴露 `@tenon/plugin-sdk` 与 `@tenon/plugin-ui` 两个虚拟模块。
- **终端与可视化**：集成 `xterm.js`（Web SSH/CMD）、`guacamole-common-js`（远程桌面）、`monaco-editor`（配置/Playbook 编辑）与 `echarts`（监控图表与数据大屏）。

## 目录结构

```text
public/               # 静态资源与浏览器 Favicon
src/
  app/                # 应用初始化、路由与模块注册中心
  modules/            # 按业务域划分的功能模块（含各自 manifest.ts）
  shared/             # API 客户端、认证、实时流客户端、分块上传、plugin-sdk
  components/         # 通用业务与 UI 组件
  layouts/            # 登录、后台主框架与向导布局
  views/              # 宿主级页面视图（含 AI Agent 工作台等）
  store/              # Pinia 状态管理
  i18n/               # 四语言词条（zh-CN / zh-TW / en / ja）
  styles/             # 全局样式与设计令牌
tests/                # 安全路由测试与 Playwright 浏览器 E2E 测试
```

## 开发与构建

环境要求：Node.js 20+（推荐 22/24）。

```bash
# 安装依赖
npm install

# 启动本地开发服务器（默认代理至本地 Tenon 后端）
npm run dev

# 类型检查
npm run type-check

# 构建标准生产产物（输出到 dist/）
npm run build

# 构建并直接输出到主仓 deploy/static（供 Nginx / 后端静态托管）
npm run buildToStatic
```

## 测试与代码检查

```bash
# 单元测试（Vitest）
npm run test:run

# 带覆盖率报告
npm run test:coverage

# 浏览器端到端测试（Playwright）
npm run test:e2e

# ESLint 检查与自动修复
npm run lint
```

## 许可证

本仓库沿用 **GNU General Public License v3.0 (GPLv3)** 许可协议，详见 [LICENSE](./LICENSE)。
