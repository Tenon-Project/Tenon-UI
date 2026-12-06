<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import user from "@/shared/api/users"
import objectUtils from "@/scripts/utils/objectUtils";
import { debounce } from '@/scripts/utils/debounce'

export default defineComponent({
  name: "selectUser",
  props: {
    label: {
      type: String,
      required: false,
      default: ""
    },
    value: {
      required: false,
    },
    multiple: {
      type: Boolean,
      required: false,
      default: false
    },
    singleLine: {
      type: Boolean,
      required: false,
      default: false
    },
    hideDetails: {
      type: [Boolean, String],
      required: false,
      default: 'auto'
    },
    required: {
      type: Boolean,
      required: false,
      default: false
    },
    errorMessages: {
      type: Array,
      required: false,
      default: () => []
    },
    returnObject: {
      type: Boolean,
      default: false
    }
  },
  emits: ["update:select_user"],
  data: () => {
    return {
      input: "",
      select: null,
      userListData: [],
      requestSeq: 0,
      userInfoRequestSeq: 0,
      unmounted: false,
      debouncedSearch: null,
    }
  },
  mounted() {
    this.debouncedSearch = debounce((search) => this.getUserList(search), 250)
    this.getUserList()
    if (this.value) this.select = this.value
  },
  unmounted() {
    this.unmounted = true
    this.requestSeq += 1
    this.userInfoRequestSeq += 1
    this.debouncedSearch?.cancel()
    this.input = ""
    this.userListData = []
  },
  methods: {
    getUserList(search = '', curr = 1, pageSize = 5) {
      const requestSeq = ++this.requestSeq
      user.getUserList(this, search, curr, pageSize).then(res => {
        if (this.unmounted || requestSeq !== this.requestSeq) return
        const items = res.data?.list
        if (!items) return
        this.userListData = items.map(({id, userName}) => ({id, userName}))
      }).catch((err) => {
        if (this.unmounted || requestSeq !== this.requestSeq) return
        console.warn('加载用户列表失败:', err)
      })
    },
    scheduleSearch(value) {
      this.requestSeq += 1
      this.debouncedSearch(typeof value === 'string' ? value : '')
    },
    returnValue(val) {
      if (!val) {
        return
      }
      if (this.returnObject) {
        return this.$emit('update:select_user', val)
      }
      if (!this.multiple && val.id !== this.value) {
        return this.$emit('update:select_user', val.id)
      }
      if (this.multiple) {
        return this.$emit('update:select_user', objectUtils.object_select_value_to_list(val, "id"))
      }
    }
  },
  watch: {
    value(val) {
      if (!val || val === this.select) {
        return
      }
      if (!(val instanceof Object)) {
        const requestSeq = ++this.userInfoRequestSeq
        user.getUserInfo(this, val).then(res => {
          if (this.unmounted || requestSeq !== this.userInfoRequestSeq) return
          if (res.status === 1) {
            const data = res.data
            if (!data) return
            this.select = {id: data.id, userName: data.userName}
          }
        }).catch((err) => {
          if (this.unmounted || requestSeq !== this.userInfoRequestSeq) return
          console.warn('加载用户信息失败:', err)
        })
      } else if ((val instanceof Object || val instanceof Array) && val !== this.select) {
        this.select = this.value
      }
    }
  }
})
</script>

<template>
  <v-autocomplete
    :label="label || $t('common.form.selectUser')"
    v-model="select"
    :required="required"
    :error-messages="errorMessages"
    @update:search="scheduleSearch"
    @update:modelValue="select => returnValue(select)"
    :items="userListData"
    :multiple="multiple"
    :chips="multiple"
    item-title="userName"
    item-value="id"
    :single-line="singleLine"
    :hide-details="hideDetails"
    return-object
    auto-select-first
  />
</template>

<style scoped>

</style>
