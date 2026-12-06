import message from "@/scripts/utils/message";
import {i18n} from "@/i18n";

const copyToken = (token: string): void => {
  copyText(token)
}

const copyText = (text: string): void => {
  navigator.clipboard.writeText(text)
  message.showSuccess(null, i18n.global.t('common.feedback.copySuccess'))
}

export default {
  copyToken,
  copyText,
}
