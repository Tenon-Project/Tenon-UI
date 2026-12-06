import message from '@/scripts/utils/message'

const warning = (msg: string): void => {
  message.showWarning(null, msg)
}

const info = (msg: string): void => {
  message.showInfo(null, msg)
}

const error = (msg: string): void => {
  message.showError(null, msg, 0)
}

export default {
  info,
  warning,
  error,
}
