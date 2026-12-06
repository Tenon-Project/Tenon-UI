import axios from '@/shared/api/http'

type UploadPayload = FormData | Record<string, unknown>

export const buildUploadUrl = (baseUrl: string, path: string): string => {
  const base = baseUrl.replace(/\/$/, '')
  return `${base}/${path.replace(/^\//, '')}`
}

export const uploadFileChunkApi = (url: string, data: FormData) => axios.post(url, data)

export const mergeUploadedFileApi = (url: string, data: FormData) => axios.post(url, data)

export const prepareS3UploadApi = (url: string, data: UploadPayload) => axios.post(url, data)

export const completeS3UploadApi = (url: string, data: UploadPayload) => axios.post(url, data)
