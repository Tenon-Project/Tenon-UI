import { defineModule } from '@/app/modules'
import appbar_default from '@/components/header/AppBar_Btn/default.vue'
import LoginView from '@/views/Login.vue'
import ForgotPasswordView from '@/views/ForgotPassword.vue'

export const authModule = defineModule({
  id: 'auth',
  routes: [
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: {
        titleKey: 'routes.login',
        pass_login: true,
        hide_sidebar: true,
        hide_app_bar: true,
        auth_surface: true,
      },
    },
    {
      path: '/forgot-password',
      name: 'forgotPassword',
      component: ForgotPasswordView,
      meta: {
        titleKey: 'routes.forgotPassword',
        pass_login: true,
        hide_sidebar: true,
        hide_app_bar: true,
        auth_surface: true,
      },
    },
    {
      path: '/init_user',
      name: 'init_user',
      components: {
        default: () => import('@/views/initUser.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.initUser',
        pass_bind_two_factor: true,
        hide_sidebar: true,
        hide_app_bar: true,
      },
    },
    {
      path: '/auth/2fa-required',
      name: 'two_factor_required',
      components: {
        default: () => import('@/views/TwoFactorRequired.vue'),
        appBarBtn: appbar_default,
      },
      meta: {
        titleKey: 'routes.twoFactorRequired',
        pass_bind_two_factor: true,
        hide_sidebar: true,
      },
    },
  ],
  permissions: [],
})
