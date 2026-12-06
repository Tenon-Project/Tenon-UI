import { createApp, Component } from 'vue'
import vuetify from '@/plugins/vuetify'
import { i18n } from '@/i18n'
import confirmDialog from '@/components/dialogs/confirmDialog.vue'
import inputDialog from '@/components/dialogs/inputDialog.vue'
import checkTwoFactorDialog from '@/components/dialogs/TwoFactor/check.vue'
import bindTwoFactorDialog from '@/components/dialogs/TwoFactor/bind.vue'

type InputSubmitHandler = (value: any) => Promise<any> | any

async function init_Dialog(component: Component, other_data: Record<string, any> = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const mountNode = document.createElement('div')
    let dialogApp: ReturnType<typeof createApp> | undefined = createApp(component, {
      close: () => {
        if (dialogApp) {
          dialogApp.unmount()
          mountNode.remove()
          dialogApp = undefined
          reject('close')
        }
      },
      confirm: (res: any) => {
        resolve(res)
        dialogApp?.unmount()
        mountNode.remove()
        dialogApp = undefined
      },
      ...other_data,
    }).use(vuetify).use(i18n)
    document.body.append(mountNode)
    dialogApp.mount(mountNode)
  })
}

const confirmLevels = new Set(['warning', 'error', 'info', 'success', 'primary'])

export function resolveConfirmText(confirmText: string | null = null): string | null {
  return confirmText && confirmLevels.has(confirmText) ? null : confirmText
}

async function confirm(title: string, text: string, confirm_text: string | null = null, close_text: string | null = null, persistent = false): Promise<any> {
  const resolvedConfirmText = resolveConfirmText(confirm_text)
  const level = confirm_text && !resolvedConfirmText ? confirm_text : null
  return init_Dialog(confirmDialog, {
    title,
    description: text,
    persistent,
    confirm_text: resolvedConfirmText,
    close_text,
    level,
  })
}

async function showInputDialog(title = '', label = '', hint = '', type = 'text', persistent = false, value: string | number | null = null, max: number | null = null, min: number | null = null, submit: InputSubmitHandler | null = null): Promise<any> {
  return init_Dialog(inputDialog, {
    title,
    label,
    hint,
    type,
    persistent,
    default_value: value,
    max,
    min,
    submit,
  })
}

async function showInput_Dialog(title = '', label = '', hint = '', type = 'text', persistent = false, value: string | number | null = null, max: number | null = null, min: number | null = null, submit: InputSubmitHandler | null = null): Promise<any> {
  return showInputDialog(title, label, hint, type, persistent, value, max, min, submit)
}

async function showVerifyTwoFactorDialog(): Promise<string> {
  return init_Dialog(checkTwoFactorDialog, {})
}

async function showBindTwoFactorDialog(inputLen = 6): Promise<void> {
  await init_Dialog(bindTwoFactorDialog, {
    flag: true,
    inputLen,
  })
}

export default {
  init_Dialog,
  confirm,
  showInputDialog,
  showInput_Dialog,
  showVerifyTwoFactorDialog,
  showBindTwoFactorDialog,
}
