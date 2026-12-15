// 宿主域共享助手：经浏览器会话的鉴权 API 调用（page.request + JWT 头）。
// 产品为 JWT 头认证（Authorization: Bearer，无会话 cookie）：page.request 不会
// 自动带鉴权头，token 需从页面存储取出后显式附加。用于运行期资源识别与
// 确认中心等深流的 API 侧读/写（浏览器仍是主断言面）。
import { type APIResponse, type Page } from '@playwright/test'

/** fetch options 是匿名内联对象类型（Playwright 类型未导出命名别名），
 *  此处按结构对齐声明，只用到 method/headers/data 三键。 */
interface FetchOptions {
  method: string
  headers: Record<string, string>
  data?: Record<string, unknown>
}

/** 从页面存储取 access token（session 模式在 sessionStorage，持久模式在 localStorage）。 */
export async function bearerToken(page: Page): Promise<string> {
  const token = await page.evaluate((): string | null =>
    window.sessionStorage.getItem('accessToken') ?? window.localStorage.getItem('accessToken'))
  if (!token) {
    throw new Error('页面存储中无 access token：须先经 loginAs 完成真实 UI 登录')
  }
  return `Bearer ${token}`
}

/** 经浏览器 API 上下文发请求：首参只认 URL 字符串（或页面抓取的
 *  Request 对象），method 必须走 options——"METHOD url" 串会被整体当作
 *  URL，命中 SPA 兜底返回 200 HTML，JSON 解析在运行期才爆。 */
async function request(
  page: Page, method: string, url: string, data?: Record<string, unknown>,
): Promise<APIResponse> {
  const options: FetchOptions = {
    method,
    headers: { Authorization: await bearerToken(page) },
  }
  if (data !== undefined) {
    options.data = data
    options.headers = { ...options.headers, 'Content-Type': 'application/json' }
  }
  return page.request.fetch(url, options)
}

/** GET 并解析 JSON 响应（原样返回 body，供调用方按各自信封契约断言）。 */
export async function getJson(page: Page, url: string): Promise<Record<string, unknown>> {
  const res = await request(page, 'GET', url)
  return JSON.parse(await res.text()) as Record<string, unknown>
}

/** GET 并校验 HTTP 200，返回响应体。 */
export async function getJsonOk(page: Page, url: string): Promise<Record<string, unknown>> {
  const res = await request(page, 'GET', url)
  if (res.status() !== 200) {
    throw new Error(`GET ${url} 返回 HTTP ${res.status()}：${(await res.text()).slice(0, 300)}`)
  }
  return JSON.parse(await res.text()) as Record<string, unknown>
}

/** POST/PUT/PATCH 并校验 HTTP 2xx，返回响应体。 */
export async function postJsonOk(
  page: Page, method: 'POST' | 'PUT' | 'PATCH', url: string,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await request(page, method, url, data)
  if (res.status() < 200 || res.status() >= 300) {
    throw new Error(`${method} ${url} 返回 HTTP ${res.status()}：${(await res.text()).slice(0, 300)}`)
  }
  return JSON.parse(await res.text()) as Record<string, unknown>
}

/** DELETE（JSON body）并校验 HTTP 2xx，返回响应体。 */
export async function deleteJsonOk(
  page: Page, url: string, data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await request(page, 'DELETE', url, data)
  if (res.status() < 200 || res.status() >= 300) {
    throw new Error(`DELETE ${url} 返回 HTTP ${res.status()}：${(await res.text()).slice(0, 300)}`)
  }
  return JSON.parse(await res.text()) as Record<string, unknown>
}

/** DELETE 原样返回（含状态码），用于权限拒绝类负向断言。 */
export async function deleteRaw(
  page: Page, url: string, data: Record<string, unknown>,
): Promise<APIResponse> {
  return request(page, 'DELETE', url, data)
}

/** POST 原样返回（含状态码与响应体），用于权限拒绝类负向断言。 */
export async function postRaw(
  page: Page, url: string, data: Record<string, unknown>,
): Promise<APIResponse> {
  return request(page, 'POST', url, data)
}
