import dialogs from '@/scripts/utils/dialogs'
import messageComponent from '@/components/dialogs/message.vue'
import { i18n } from '@/i18n'
import { getApiMessage } from '@/scripts/utils/apiMessage'
import { ApiResponse } from '@/types/api'

interface MessagePayload {
  text: string
  type: string
  timeout: number
}

interface QueuedMessage {
  payload: MessagePayload
  resolve: (value: any) => void
}

const messageQueue: QueuedMessage[] = []
let showingMessage = false

function t(key: string, params: Record<string, any> = {}): string {
  return i18n.global.t(key, params)
}

function enqueueMessage(payload: MessagePayload): Promise<any> {
  return new Promise(resolve => {
    messageQueue.push({
      payload,
      resolve,
    })
    void flushMessageQueue()
  })
}

async function flushMessageQueue(): Promise<void> {
  if (showingMessage) return
  showingMessage = true

  while (messageQueue.length > 0) {
    const currentMessage = messageQueue.shift()
    if (!currentMessage) continue

    try {
      const result = await dialogs.init_Dialog(messageComponent, currentMessage.payload)
      currentMessage.resolve(result)
    } catch (_error) {
      currentMessage.resolve({ reason: 'dismissed' })
    }
  }

  showingMessage = false
}

function showApiErrorMsg(el: any, message: string | ApiResponse, status: number | null = null, close_delay = 3000): Promise<any> {
  const resolvedMessage = typeof message === 'object'
    ? getApiMessage(message, 'common.feedback.operationFailed')
    : message
  return enqueueMessage({
    text: t('common.feedback.apiError', {
      message: resolvedMessage,
      status: status ? t('common.feedback.statusSuffix', { status }) : '',
    }),
    type: 'error',
    timeout: close_delay,
  })
}

function showApiSuccess(el: any, response: any, fallbackKey = 'api.common.success', close_delay = 3000): Promise<any> {
  return enqueueMessage({
    text: getApiMessage(response, fallbackKey),
    type: 'success',
    timeout: close_delay,
  })
}

function showApiWarning(el: any, response: any, fallbackKey = 'common.feedback.warning', close_delay = 3000): Promise<any> {
  return enqueueMessage({
    text: getApiMessage(response, fallbackKey),
    type: 'warning',
    timeout: close_delay,
  })
}

function showApiError(el: any, response: any, fallbackKey = 'common.feedback.operationFailed', close_delay = 3000): Promise<any> {
  return enqueueMessage({
    text: getApiMessage(response, fallbackKey),
    type: 'error',
    timeout: close_delay,
  })
}

function showSuccess(el: any, message: string, close_delay = 3000): Promise<any> {
  return enqueueMessage({
    text: message,
    type: 'success',
    timeout: close_delay,
  })
}

function showInfo(el: any, message: string, close_delay = 3000): Promise<any> {
  return enqueueMessage({
    text: message,
    type: 'info',
    timeout: close_delay,
  })
}

function showWarning(el: any, message: string, close_delay = 3000): Promise<any> {
  return enqueueMessage({
    text: message,
    type: 'warning',
    timeout: close_delay,
  })
}

function showError(el: any, message: string, close_delay = 3000): Promise<any> {
  return enqueueMessage({
    text: message,
    type: 'error',
    timeout: close_delay,
  })
}

export default {
  showApiErrorMsg,
  showApiSuccess,
  showApiWarning,
  showApiError,
  showSuccess,
  showInfo,
  showWarning,
  showError,
}
