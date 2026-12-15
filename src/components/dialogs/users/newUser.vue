<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import { addUserApi } from "@/shared/api/users";
import message from "@/scripts/utils/message";
import PermissionGroupTable from "@/components/tables/users/permissionGroupTable.vue";
import { protectPassword } from "@/scripts/utils/passwordTransport";
import { useMessageCenter } from "@/shared/composables/useMessageCenter";

export default defineComponent({
  name: "newUser",
  components: {PermissionGroupTable},
  emits: ['close'],
  props: {
    flag: {
      type: Boolean,
      required: true
    }
  },
  data() {
    return {
      userName: null,
      realName: null,
      email: null,
      phone: null,
      password: null,
      disable: false,
      roleId: null,
      maxLoginDevices: 3,
      submitting: false,
      errors: {
        userName: [],
        realName: [],
        email: [],
        password: [],
        roleId: [],
        maxLoginDevices: []
      }
    }
  },
  computed: {
    phoneBindingEnabled() {
      return useMessageCenter().phoneBindingEnabled.value
    }
  },
  methods: {
    clearErrors() {
      for (const key of Object.keys(this.errors)) {
        this.errors[key] = []
      }
    },
    validate() {
      this.clearErrors()
      const userName = String(this.userName || '').trim()
      const realName = String(this.realName || '').trim()
      const email = String(this.email || '').trim()
      const password = String(this.password || '')
      const maxLoginDevices = Number(this.maxLoginDevices)
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

      if (!userName) {
        this.errors.userName = [this.$t('common.validation.required')]
      } else if (userName.length < 3 || userName.length > 20) {
        this.errors.userName = [this.$t('userManagement.validation.usernameLength')]
      }
      if (realName && (realName.length < 2 || realName.length > 20)) {
        this.errors.realName = [this.$t('userManagement.validation.realNameLength')]
      }
      if (email && !emailPattern.test(email)) {
        this.errors.email = [this.$t('common.validation.email')]
      }
      if (!password) {
        this.errors.password = [this.$t('common.validation.required')]
      }
      if (this.roleId == null || this.roleId === '') {
        this.errors.roleId = [this.$t('permissionManagement.validation.permissionRequired')]
      }
      if (!Number.isInteger(maxLoginDevices) || maxLoginDevices < 1 || maxLoginDevices > 50) {
        this.errors.maxLoginDevices = [this.$t('userManagement.validation.maxLoginDevices')]
      }
      return Object.values(this.errors).every((items) => items.length === 0)
    },
    async submit() {
      /**
       * 新增用户
       */
      if (this.submitting) return
      if (!this.validate()) return
      this.submitting = true
      try {
        const passwordPayload = await protectPassword(String(this.password || ''), 'password', 'encrypted_password')
        const userPayload = {
          userName: this.userName,
          realName: this.realName,
          email: this.email,
          ...passwordPayload,
          disable: this.disable,
          roleId: this.roleId,
          maxLoginDevices: Number(this.maxLoginDevices) || 1
        }
        if (this.phoneBindingEnabled && this.phone) {
          userPayload.phone = this.phone
        }
        const res = await addUserApi(userPayload)
        const status = res.status
        if (status !== 1) {
          message.showApiErrorMsg(this, res, status)
        } else {
          message.showApiSuccess(this, res, 'api.user.created')
          this.close()
        }
      } catch (err) {
        message.showApiErrorMsg(this, err)
      } finally {
        this.submitting = false
      }
    },
    close() {
      this.$emit('close')
    }
  },
  watch: {
    flag(val) {
      if (val) {
        void useMessageCenter().refreshMeta(true)
      } else {
        this.userName = null
        this.realName = null
        this.email = null
        this.phone = null
        this.password = null
        this.disable = false
        this.roleId = null
        this.maxLoginDevices = 3
        this.submitting = false
        this.clearErrors()
      }
    }
  }
})
</script>

<template>
  <v-dialog
    id="inputDialog"
    class="new-user-dialog"
    :model-value="flag"
    width="min(540px, calc(100vw - 24px))"
    persistent
  >
    <v-card>
      <v-card-title>{{ $t('userManagement.dialogs.add') }}</v-card-title>
      <v-card-text>
        <v-text-field variant="outlined" density="comfortable" class="mb-3" hide-details="auto"
          required
          :label="$t('userManagement.fields.username')"
          type="text"
          v-model="userName"
          :error-messages="errors.userName"
          @update:model-value="errors.userName = []"
        ></v-text-field>
        <v-text-field variant="outlined" density="comfortable" class="mb-3" hide-details="auto"
          :label="$t('userManagement.fields.realName')"
          type="text"
          v-model="realName"
          :error-messages="errors.realName"
          @update:model-value="errors.realName = []"
        ></v-text-field>
        <v-text-field variant="outlined" density="comfortable" class="mb-3" hide-details="auto"
          :label="$t('userManagement.fields.emailAddress')"
          type="email"
          v-model="email"
          :error-messages="errors.email"
          @update:model-value="errors.email = []"
        ></v-text-field>
        <v-text-field v-if="phoneBindingEnabled" variant="outlined" density="comfortable" class="mb-3" hide-details="auto"
          :label="$t('messages.fields.phone')"
          type="tel"
          v-model="phone"
          placeholder="+8613800138000"
        ></v-text-field>
        <v-text-field variant="outlined" density="comfortable" class="mb-3" hide-details="auto"
          required
          :label="$t('userManagement.fields.initialPassword')"
          type="password"
          v-model="password"
          :error-messages="errors.password"
          @update:model-value="errors.password = []"
        ></v-text-field>
        <v-text-field variant="outlined" density="comfortable" class="mb-3" hide-details="auto"
          required
          :label="$t('userManagement.fields.maxLoginDevices')"
          type="number"
          min="1"
          max="50"
          v-model.number="maxLoginDevices"
          :error-messages="errors.maxLoginDevices"
          @update:model-value="errors.maxLoginDevices = []"
        ></v-text-field>
        <div>
          <div class="d-flex align-center justify-space-between mb-2">
            <span class="text-caption">
              {{ $t('userManagement.fields.permission') }}
              <span class="sm-required-star" aria-hidden="true">*</span>
            </span>
            <v-btn size="x-small" variant="text" color="warning" :disabled="roleId == null" @click="roleId = null; errors.roleId = []">
              {{ $t('userManagement.actions.clearSelection') }}
            </v-btn>
          </div>
          <div class="new-user-permission-box">
            <permission-group-table :select="roleId" @update="args => {this.roleId = args; this.errors.roleId = []}"/>
            <div v-if="errors.roleId.length" class="text-error text-caption mt-2">
              {{ errors.roleId[0] }}
            </div>
          </div>
        </div>
        <v-switch color="primary" :label="$t('userManagement.fields.disabled')" v-model="disable" hide-details class="mt-2"></v-switch>
      </v-card-text>
      <v-card-actions>
        <v-spacer/>
        <v-btn variant="text" :disabled="submitting" @click="close()">{{ $t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" rounded="lg" :loading="submitting" :disabled="submitting" @click="submit()">{{ $t('common.actions.confirm') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
:global(.new-user-dialog:not(.v-overlay--active) > .v-overlay__scrim),
:global(.new-user-dialog:not(.v-overlay--active) > .v-overlay__content) {
  pointer-events: none;
}

.new-user-permission-box {
  padding: 12px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: var(--sm-radius, 8px);
}
</style>
