import axios from "@/shared/api/http";
import { apiUsersPath } from "@/shared/api/paths";

function checkTwoFactorCode(code: string) {
  return axios.get(apiUsersPath('/init/check-2fa'), {
    params: {
      code: code
    }
  })
}

export default {
  checkTwoFactorCode
}
