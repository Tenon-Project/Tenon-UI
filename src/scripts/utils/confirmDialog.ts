import dialogs from "@/scripts/utils/dialogs";

const confirmDialog = (title: string, content: string, callback: () => void, level: 'warning' | 'error' | 'info' | 'success' = 'warning'): void => {
  dialogs.confirm(title, content, level)
    .then((r) => {
      if (r){
        callback()
      }
    })
}

export default confirmDialog
