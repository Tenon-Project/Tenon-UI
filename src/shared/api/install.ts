import axios from "@/shared/api/http";
import type {
  CheckEnvPayload,
  ValidateAdminPayload,
  ValidateBasicConfigPayload,
  ValidateDatabasePayload,
  ValidateRedisPayload,
  ValidateSecurityPayload,
  TestEmailPayload,
  ValidateExternalServicesPayload,
  CompleteInstallPayload,
} from "@/types/install";

let installSessionToken = ''

const rememberInstallToken = (response: { data?: unknown }) => {
    const payload = response?.data
    const data = payload && typeof payload === 'object' && 'data' in payload
        ? (payload as { data?: unknown }).data
        : payload
    if (data && typeof data === 'object' && typeof (data as { install_token?: unknown }).install_token === 'string') {
        installSessionToken = String((data as { install_token: string }).install_token)
    }
    return response
}

const installTokenConfig = () => (
    installSessionToken
        ? { headers: { 'X-Install-Token': installSessionToken } }
        : {}
)

export const getInstallStatusApi = () => {
    return axios.get('/api/install/status')
}

export const getInstallStateApi = () => {
    return axios.get('/api/install/state')
}

export const getInitialDataApi = () => {
    return axios.get('/api/install/initial-data').then(rememberInstallToken)
}

export const checkEnvApi = (data: CheckEnvPayload) => {
    return axios.post('/api/install/check-env', data, installTokenConfig())
}

export const validateAdminApi = (data: ValidateAdminPayload) => {
    return axios.post('/api/install/validate/admin', data)
}

export const validateBasicConfigApi = (data: ValidateBasicConfigPayload) => {
    return axios.post('/api/install/validate/basic-config', data)
}

export const validateDatabaseApi = (data: ValidateDatabasePayload) => {
    return axios.post('/api/install/validate/database', data)
}

export const validateRedisApi = (data: ValidateRedisPayload) => {
    return axios.post('/api/install/validate/redis', data)
}

export const validateSecurityApi = (data: ValidateSecurityPayload) => {
    return axios.post('/api/install/validate/security', data)
}

export const testEmailApi = (data: TestEmailPayload) => {
    return axios.post('/api/install/test-email', data, installTokenConfig())
}

export const validateExternalServicesApi = (data: ValidateExternalServicesPayload) => {
    return axios.post('/api/install/validate/external-services', data)
}

export const completeInstallApi = (data: CompleteInstallPayload) => {
    return axios.post('/api/install/complete', data)
}
