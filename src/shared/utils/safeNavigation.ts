/**
 * 仅允许由不可信元数据驱动的 HTTP(S) 绝对导航地址。
 *
 * 插件协议、短期下载链接等值最终会交给浏览器导航，不能把协议相对、
 * javascript:、data: 或相对路径误当作外部可信地址。
 */
export function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('\\')) return null

  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.toString()
  } catch {
    return null
  }
}

/** 站内跳转只接受绝对路径，拒绝协议相对和外部地址。 */
export function safeInternalRedirect(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null
  return value
}

/** 登录跳转将片段留在浏览器端，不把能力凭证编码进查询参数。 */
export function loginRedirectParts(value:string):{redirect:string;hash:string} {
  const target=safeInternalRedirect(value) || '/'
  const index=target.indexOf('#')
  return {redirect:index<0 ? target:target.slice(0,index),hash:index<0 ? '':target.slice(index)}
}

/** 登录和二次验证完成后恢复站内目标及浏览器片段。 */
export function restoreInternalRedirect(value:unknown,hash:unknown):string | null {
  const target=safeInternalRedirect(value)
  if(!target) return null
  return typeof hash==='string' && hash.startsWith('#') ? loginRedirectParts(target).redirect+hash:target
}
