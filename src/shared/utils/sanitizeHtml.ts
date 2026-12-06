const HTML_ALLOWED_TAGS = new Set([
  'a', 'b', 'blockquote', 'br', 'code', 'div', 'em', 'h1', 'h2', 'h3', 'h4',
  'h5', 'h6', 'hr', 'i', 'li', 'ol', 'p', 'pre', 'span', 'strong', 'table',
  'tbody', 'td', 'th', 'thead', 'tr', 'u', 'ul',
])

const SVG_ALLOWED_TAGS = new Set([
  'circle', 'clipPath', 'defs', 'ellipse', 'g', 'line', 'linearGradient',
  'path', 'polygon', 'polyline', 'radialGradient', 'rect', 'stop', 'svg',
  'title', 'use',
])

const GLOBAL_ALLOWED_ATTRS = new Set([
  'aria-hidden', 'aria-label', 'class', 'height', 'id', 'role', 'style',
  'title', 'viewBox', 'width',
])

const HTML_ALLOWED_ATTRS = new Set([
  ...GLOBAL_ALLOWED_ATTRS,
  'align', 'alt', 'colspan', 'href', 'rel', 'rowspan', 'target',
])

const SVG_ALLOWED_ATTRS = new Set([
  ...GLOBAL_ALLOWED_ATTRS,
  'clip-path', 'cx', 'cy', 'd', 'dx', 'dy', 'fill', 'fill-opacity',
  'fill-rule', 'focusable', 'fx', 'fy', 'gradientTransform', 'gradientUnits',
  'marker-end', 'marker-mid', 'marker-start', 'offset', 'opacity', 'points',
  'preserveAspectRatio', 'r', 'rx', 'ry', 'spreadMethod', 'stop-color',
  'stop-opacity', 'stroke', 'stroke-dasharray', 'stroke-dashoffset',
  'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity',
  'stroke-width', 'transform', 'x', 'x1', 'x2', 'xlink:href', 'y', 'y1', 'y2',
])

const DROP_SUBTREE_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'applet', 'base', 'form',
  'input', 'button', 'select', 'textarea', 'meta', 'link', 'noscript',
  'template', 'foreignobject', 'animate', 'animatemotion', 'animatetransform',
  'set', 'handler', 'maction', 'math', 'audio', 'video', 'source', 'img',
])

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:'])

function isSafeUrl(value: string, allowFragment = false) {
  const trimmed = value.trim()
  if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('\\') || trimmed.startsWith('/\\')) return false
  if (allowFragment && trimmed.startsWith('#')) return true
  try {
    return SAFE_URL_PROTOCOLS.has(new URL(trimmed, window.location.origin).protocol)
  } catch {
    return false
  }
}

function cleanStyle(value: string) {
  const style = value.trim()
  if (/expression\s*\(|url\s*\(|@import|behavior\s*:/i.test(style)) return ''
  return style
}

function sanitizeNode(node: Element, allowedTags: Set<string>, allowedAttrs: Set<string>, svgMode: boolean) {
  for (const child of Array.from(node.children)) {
    const tag = child.tagName
    const normalizedTag = tag.toLowerCase()
    if (!allowedTags.has(normalizedTag) && !allowedTags.has(tag)) {
      if (DROP_SUBTREE_TAGS.has(normalizedTag)) {
        child.remove()
        continue
      }
      // 先递归清洗未知容器的子树，再解包替换，避免 <foo><img onerror=...></foo> 绕过。
      sanitizeNode(child, allowedTags, allowedAttrs, svgMode)
      child.replaceWith(...Array.from(child.childNodes))
      continue
    }

    for (const attr of Array.from(child.attributes)) {
      const name = attr.name
      const normalizedName = name.toLowerCase()
      const value = attr.value
      if (normalizedName.startsWith('on') || !allowedAttrs.has(name) && !allowedAttrs.has(normalizedName)) {
        child.removeAttribute(name)
        continue
      }
      if ((normalizedName === 'href' || normalizedName === 'src') && !isSafeUrl(value, svgMode)) {
        child.removeAttribute(name)
        continue
      }
      if (normalizedName === 'xlink:href' && !isSafeUrl(value, true)) {
        child.removeAttribute(name)
        continue
      }
      if (normalizedName === 'style') {
        const safeStyle = cleanStyle(value)
        if (safeStyle) child.setAttribute(name, safeStyle)
        else child.removeAttribute(name)
      }
    }
    if (normalizedTag === 'a' && child.getAttribute('target')?.toLowerCase() === '_blank') {
      child.setAttribute('rel', 'noopener noreferrer')
    }
    sanitizeNode(child, allowedTags, allowedAttrs, svgMode)
  }
}

export function sanitizeHtml(value: string) {
  const template = document.createElement('template')
  template.innerHTML = value || ''
  sanitizeNode(template.content as unknown as Element, HTML_ALLOWED_TAGS, HTML_ALLOWED_ATTRS, false)
  return template.innerHTML
}

export function sanitizeSvg(value: string) {
  const template = document.createElement('template')
  template.innerHTML = value || ''
  sanitizeNode(template.content as unknown as Element, SVG_ALLOWED_TAGS, SVG_ALLOWED_ATTRS, true)
  return template.innerHTML
}
