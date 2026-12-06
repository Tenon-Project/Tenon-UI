import axios from '@/shared/api/http'

export const getScreenDataApi = () => {
  return axios.get('/api/screen/data')
}
