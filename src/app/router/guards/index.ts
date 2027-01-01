import type { Router } from 'vue-router'
import { tokenStorage } from '@/shared/auth/tokenStorage'
import {loginRedirectParts} from '@/shared/utils/safeNavigation'
import { allowsAnonymousAccess, explicitlyRequiresAuth } from '@/app/router/guards/meta'

/**
 * Lightweight token-presence guard.
 *
 * Runs a token check and same-origin session handoff before login_status().
 * Only redirects when a route explicitly opts in via `meta.requiresAuth === true`.
 * Routes that use `pass_login` (login/install/error pages) are always skipped.
 */
export function installGuards(router: Router) {
  router.beforeEach(async (to, _from, next) => {
    if (allowsAnonymousAccess(to)) {
      return next()
    }

    if (!explicitlyRequiresAuth(to)) {
      return next()
    }

    if (!tokenStorage.getAccess()) await tokenStorage.resumeSharedSession()
    const token = tokenStorage.getAccess()
    if (!token) {
      const {redirect,hash}=loginRedirectParts(to.fullPath)
      return next({name:'login',query:{redirect},hash})
    }

    next()
  })
}
