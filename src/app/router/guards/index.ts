import type { Router } from 'vue-router'
import { tokenStorage } from '@/shared/auth/tokenStorage'
import {loginRedirectParts} from '@/shared/utils/safeNavigation'
import { allowsAnonymousAccess, explicitlyRequiresAuth } from '@/app/router/guards/meta'

/**
 * Lightweight token-presence guard.
 *
 * Runs a fast synchronous check before the heavier async login_status() guard.
 * Only redirects when a route explicitly opts in via `meta.requiresAuth === true`.
 * Routes that use `pass_login` (login/install/error pages) are always skipped.
 */
export function installGuards(router: Router) {
  router.beforeEach((to, _from, next) => {
    if (allowsAnonymousAccess(to)) {
      return next()
    }

    if (!explicitlyRequiresAuth(to)) {
      return next()
    }

    const token = tokenStorage.getAccess()
    if (!token) {
      const {redirect,hash}=loginRedirectParts(to.fullPath)
      return next({name:'login',query:{redirect},hash})
    }

    next()
  })
}
