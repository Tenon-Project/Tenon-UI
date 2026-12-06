<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import user from "@/shared/api/users"
import InputDialog from "@/components/dialogs/input/inputDialog.vue";

export default defineComponent({
  name: "resetPassword",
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
  mounted() {
    this.newValue = this.value
  },
  watch: {
    flag(val) {
      if (!val) {
        this.value = null
      }
    }
  },
  methods: {
    submit() {
      /**
       * 提交
       */
      user.updateUserInfo(this, this.uid, {password: this.value}).then(()=>{
        this.close()
      })
    },
    close() {
      this.$emit('close')
    }
  }
})
</script>

<template>
  <input-dialog
    :title="$t('userManagement.dialogs.resetPassword')"
    :label="$t('userManagement.validation.passwordComplexity')"
    type="password"
    :flag="flag"
    :value="value"
    @close="close"
    @update="args => {value = args}"
    @confirm="submit()"/>
</template>

<style scoped>

</style>
