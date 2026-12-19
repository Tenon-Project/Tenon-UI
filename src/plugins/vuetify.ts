/**
 * plugins/vuetify.js
 *
 * Framework documentation: https://vuetifyjs.com`
 */

import '@mdi/font/css/materialdesignicons.css'

import {aliases, mdi} from 'vuetify/iconsets/mdi'

import 'vuetify/styles'

import {createVuetify} from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { md3 } from 'vuetify/blueprints'
import {en, ja, zhHans, zhHant} from 'vuetify/locale'
import {getVuetifyLocale} from '@/i18n'
import { darkSemanticColors, lightSemanticColors } from '@/plugins/themeColors'

const THEME_STORAGE_KEY = 'tenon-theme'

function getInitialTheme() {
  if (typeof window === 'undefined') return 'light'

  const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
  if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme

  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

// https://vuetifyjs.com/en/introduction/why-vuetify/#feature-guides
export default createVuetify({
  blueprint: md3,
  defaults: {
    VTextField: {
      variant: 'outlined',
      density: 'comfortable',
      color: 'primary',
    },
    VSelect: {
      variant: 'outlined',
      density: 'comfortable',
      color: 'primary',
    },
    VAutocomplete: {
      variant: 'outlined',
      density: 'comfortable',
      color: 'primary',
    },
    VTextarea: {
      variant: 'outlined',
      density: 'comfortable',
      color: 'primary',
    },
    VCombobox: {
      variant: 'outlined',
      density: 'comfortable',
      color: 'primary',
    },
    VFileInput: {
      variant: 'outlined',
      density: 'comfortable',
      color: 'primary',
    },
    VSwitch: {
      color: 'primary',
    },
    VBtnGroup: {
      rounded: 'lg',
      VBtn: {
        rounded: null,
      },
    },
    VBtnToggle: {
      rounded: 'lg',
      VBtn: {
        rounded: null,
      },
    },
    VTable: {
      hover: true,
    },
    VDataTable: {
      hover: true,
    },
    VDataTableServer: {
      hover: true,
    },
  },
  locale: {
    locale: getVuetifyLocale() || 'zhHans',
    fallback: 'zhHans',
    messages: {en, ja, zhHans, zhHant},
  },
  components: {
    ...components,
  },
  directives,
  theme: {
    defaultTheme: getInitialTheme() || 'light',
    themes: {
      light: {
        colors: {
          background: '#F5F7FA',
          surface: '#FFFFFF',
          'surface-variant': '#EEF2F7',
          'on-surface-variant': '#344054',
          primary: '#1867C0',
          appbar: '#1867C0',
          'on-appbar': '#FFFFFF',
          ...lightSemanticColors,
        },
      },
      dark: {
        dark: true,
        colors: {
          background: '#18191B',
          surface: '#252629',
          'surface-variant': '#323438',
          'on-surface-variant': '#D7DADE',
          primary: '#9BB7D4',
          appbar: '#141518',
          'on-appbar': '#F4F5F7',
          ...darkSemanticColors,
        },
      },
    },
  },
  icons: {
    defaultSet: 'mdi',
    aliases,
    sets: {
      mdi,
    },
  },
})
