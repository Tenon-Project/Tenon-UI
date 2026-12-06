<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import user from "@/shared/api/users"
import message from "@/scripts/utils/message";
import InputDialog from "@/components/dialogs/input/inputDialog.vue";
export default defineComponent({
  name: "editUsername",
  components: {InputDialog},
  emits: ['close'],
  props: {
    flag: {
      type: Boolean,
      required: true
    },
    uid: {
      type: Number,
      required: true
    }
  },
  data() {
    return {
      value: null,
      newValue: null
    }
  },
  watch: {
    flag(val) {
      if (!val) {
        this.value = null
      } else {
        user.getUserInfo(this, this.uid).then(res=>{
          const data = res.data; if (!data) return;
          this.value = data.userName
          this.newValue = this.value
        }).catch((err) => { console.warn('加载用户信息失败:', err) })
      }
    },
  },
  methods: {
    submit() {
      /**
       * 提交
       */
      user.updateUserInfo(this, this.uid, {userName: this.value}).then(()=>{
        this.close()
      }).catch((err) => { message.showApiError(this, err) })
    },
    close() {
      this.$emit('close')
    }
  }
})
</script>

<template>
  <input-dialog
    :title="$t('userManagement.dialogs.editUsername')"
    :flag="flag"
    :value="value"
    @close="close"
    @update="args => {value = args}"
    @confirm="submit()"/>
</template>

<style scoped>

</style>
