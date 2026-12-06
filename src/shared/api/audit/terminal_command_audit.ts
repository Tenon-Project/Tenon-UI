import axios from "@/shared/api/http";
import {saveAs} from "file-saver";
import type { TerminalNodeItem } from "@/types/audit";
import { apiAuditPath } from "@/shared/api/paths";

const terminalRecordPath = (path = '') => apiAuditPath(`/terminal-records${path.startsWith('/') ? path : path ? `/${path}` : ''}`)

function load_node_list(): Promise<TerminalNodeItem[]> {
  return new Promise((resolve) => {
    axios.get(terminalRecordPath('/nodes')).then(res => {
      resolve(res.data)
    })
  })
}

function load_node_terminal_user_list(node_uuid: string) {
  return axios.get(terminalRecordPath('/users'), {
    params: {
      node_uuid: node_uuid
    }
  })
}

function load_user_terminal_session_list(node_uuid: string, user_uuid: string) {
  return axios.get(terminalRecordPath('/sessions'), {
    params: {
      node_uuid: node_uuid,
      user_id: user_uuid
    }
  })
}

function open_download_session_window(node_uuid: string, session_uuid: string) {
  return axios.get(terminalRecordPath('/download'), {
    params: {
      node_uuid,
      session_uuid,
    },
    responseType: 'blob',
  }).then((res) => {
    saveAs(res.data, `${session_uuid}.cast`)
  })
}

export default {
  load_node_list,
  load_node_terminal_user_list,
  load_user_terminal_session_list,
  open_download_session_window
}
