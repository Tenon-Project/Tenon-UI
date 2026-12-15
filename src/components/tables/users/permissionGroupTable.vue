<script lang="ts">
// @ts-nocheck
import { defineComponent, useId } from 'vue'
import permission from "@/shared/api/permission";

export default defineComponent({
  name: "permissionGroupTable",
  emits: ['update'],
  setup() {
    return { roleInputPrefix: useId() }
  },
  props: {
    select: {
      type: [Number, String],
      required: false,
      default: null
    }
  },
  data() {
    return {
      select_copy: null,
      search: "",
      list: [],
      currentPage: 1,
      maxPage: 1
    }
  },
  mounted() {
    this.syncSelectedRole(this.select)
    this.loadRoles()
  },
  methods: {
    syncSelectedRole(value) {
      this.select_copy = value == null || value === '' ? null : Number(value)
    },
    loadRoles(search = "", page = 1, pageSize = 20) {
      /**
       * 加载角色列表
       */
      permission.listGroups(
        search,
        page,
        pageSize
      ).then(res => {
        const data = res ?? {}
        this.maxPage = Number(data.maxPage ?? 0)
        this.currentPage = Number(data.currentPage ?? page)
        this.list = Array.isArray(data.list) ? data.list : []
      }).catch(() => {
        this.maxPage = 0
        this.currentPage = page
        this.list = []
      })
    },
  },
  watch: {
    select(val) {
      this.syncSelectedRole(val)
    },
    search(val) {
      this.loadRoles(val)
    }
  }
})
</script>

<template>
  <div class="toolsBar">
    <v-text-field
      id="searchUser"
      class="search"
      density="compact"
      :label="$t('permissionManagement.placeholders.searchGroup')"
      variant="solo-filled"
      single-line
      hide-details
      v-model="search">
    </v-text-field>
  </div>
  <v-table>
    <thead>
    <tr>
      <th class="text-left">
        {{ $t('permissionManagement.fields.select') }}
      </th>
      <th class="text-left">
        {{ $t('permissionManagement.fields.roleId') }}
      </th>
      <th class="text-left">
        {{ $t('permissionManagement.fields.groupName') }}
      </th>
    </tr>
    </thead>
    <tbody>
    <tr
      v-for="item in list"
      :key="item.id"
    >
      <td>
        <input
          :id="`${roleInputPrefix}-${item.id}`"
          type="radio"
          :name="roleInputPrefix"
          :value="item.id"
          @input="$emit('update', Number($event.target.value))"
          v-model="select_copy">
      </td>
      <td>{{ item.id }}</td>
      <td><label :for="`${roleInputPrefix}-${item.id}`" class="d-block py-3 cursor-pointer">{{ item.name }}</label></td>
    </tr>
    </tbody>
  </v-table>
  <v-pagination
    v-model="currentPage"
    v-if="maxPage > 1"
    :length="maxPage"
    :total-visible="6"
    prev-icon="mdi:mdi-menu-left"
    next-icon="mdi:mdi-menu-right"
    rounded="circle"
    @update:model-value="page => loadRoles(search, Number(page))"
  ></v-pagination>
</template>

<style scoped>

</style>
