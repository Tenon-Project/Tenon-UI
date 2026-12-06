import axios from "@/shared/api/http";
import type { LoginPayload, WsTicketRequest } from "@/types/auth";

export const loginApi = (payload: LoginPayload) => {
  return axios.post("/api/auth/login", payload)
}

export const logoutApi = () => {
  return axios.post("/api/auth/logout")
}

export const refreshTokenApi = (refresh: string) => {
  return axios.post("/api/auth/refresh", { refresh })
}

export const getStatusApi = () => {
  return axios.get("/api/auth/status")
}

export const getPublicKeyApi = () => {
  return axios.get("/api/auth/public-key")
}

export const getLoginCaptchaChallengeApi = (username = '') => {
  return axios.get("/api/auth/captcha/challenge", {
    params: username ? { username } : {},
  })
}

export const getOAuth2LoginMethodsApi = (params: Record<string, unknown> = {}) => {
  return axios.get("/api/oauth2/login-methods", { params })
}

export const getPluginLoginMethodsApi = (params: Record<string, unknown> = {}) => {
  return axios.get("/api/plugins/login-methods", { params })
}

export const exchangeOAuth2LoginTicketApi = (ticket: string) => {
  return axios.post("/api/oauth2/login-ticket/exchange", { ticket })
}

export const verifyOAuth2TwoFactorApi = (
  ticket: string,
  code: string,
  method = '',
) => {
  return axios.post("/api/oauth2/two-factor/verify", { ticket, code, method })
}

export const getOAuth2TwoFactorStateApi = (ticket: string) => {
  return axios.post("/api/oauth2/two-factor/state", { ticket })
}

export const createWsTicketApi = (payload: WsTicketRequest = {}) => {
  return axios.post("/api/auth/ws-ticket", payload)
}

export const createDownloadTicketApi = () => {
  return axios.post("/api/auth/download-ticket")
}

export const fetchWsSigningKeyApi = (token: string) => {
  return axios.get("/api/nodes/signing-key", { params: { token } })
}

export const requestPasswordResetApi = (
  realName: string,
  email: string,
  captcha: Record<string, unknown>,
) => {
  return axios.post("/api/auth/password-reset/request", { realName, email, captcha })
}

export const resetForgotPasswordApi = (
  username: string,
  code: string,
  newPassword: string,
) => {
  return axios.post("/api/auth/forgot-password/reset", {
    username,
    code,
    new_password: newPassword,
  })
}
