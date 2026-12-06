import type { RouteLocationNormalized } from 'vue-router'

export function allowsAnonymousAccess(to: Pick<RouteLocationNormalized, 'meta'>): boolean {
  return to.meta.pass_login === true || to.meta.requiresAuth === false
}

export function explicitlyRequiresAuth(to: Pick<RouteLocationNormalized, 'meta'>): boolean {
  return to.meta.requiresAuth === true && !allowsAnonymousAccess(to)
}
