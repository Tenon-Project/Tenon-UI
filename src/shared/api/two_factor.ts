import axios from "@/shared/api/http";
import { apiAuthPath } from "@/shared/api/paths";

function codePayload(code: string, method = "") {
  const payload: { code: string; method?: string } = { code }
  if (method) payload.method = method
  return payload
}

class BindTwoFactor {
  start(method = "") {
    return axios.post(apiAuthPath("/2fa/bind/start"), method ? { method } : {})
  }

  sendEmailCode() {
    return axios.get(apiAuthPath("/2fa/bind/send-email"))
  }

  verifyEmailCode(code: string) {
    return axios.post(apiAuthPath("/2fa/bind/verify-email"), {
      code
    })
  }

  confirmCode(code: string, method = "") {
    return axios.post(apiAuthPath("/2fa/bind/confirm"), codePayload(code, method))
  }
}

class UnbindTwoFactor {
  sendEmailCode() {
    return axios.get(apiAuthPath("/2fa/unbind/send-email"))
  }

  confirmEmailCode(code: string, method = "") {
    return axios.post(apiAuthPath("/2fa/unbind/confirm-email"), codePayload(code, method))
  }

  confirmCode(code: string, method = "") {
    return axios.post(apiAuthPath("/2fa/unbind"), codePayload(code, method))
  }
}

class VerifyTwoFactor {
  verifyCode(code: string, method = "") {
    return axios.post(apiAuthPath("/2fa/verify"), codePayload(code, method))
  }
}

function state() {
  return axios.get(apiAuthPath("/2fa/state"))
}

function challenge(method = "", purpose = "login") {
  return axios.post(apiAuthPath("/2fa/challenge"), { method, purpose })
}

function generateRecoveryCodes() {
  return axios.post(apiAuthPath("/2fa/recovery-codes/generate"))
}

function listRecoveryCodes() {
  return axios.get(apiAuthPath("/2fa/recovery-codes"))
}

export default {
  bind: BindTwoFactor,
  unbind: UnbindTwoFactor,
  verify: VerifyTwoFactor,
  state,
  challenge,
  generateRecoveryCodes,
  listRecoveryCodes,
}
