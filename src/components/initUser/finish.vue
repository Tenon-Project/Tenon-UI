<script lang="ts">
import { defineComponent } from 'vue'

export default defineComponent({
  name: "init_user_finish",
  props: {
    username: {
      type: String,
      default: '',
    },
    email: {
      type: String,
      default: '',
    },
  },
})
</script>

<template>
  <section class="init-user-finish" data-test="init-user-finish">
    <v-icon icon="mdi-check-circle-outline" color="success" size="56" />

    <div class="init-user-finish__copy">
      <h2>{{ $t('userInfo.init.completeTitle') }}</h2>
      <p>{{ $t('userInfo.init.completeText') }}</p>
    </div>

    <div v-if="username || email" class="init-user-finish__summary">
      <div v-if="username" class="init-user-finish__row">
        <span>{{ $t('userInfo.basic.fields.username') }}</span>
        <strong>{{ username }}</strong>
      </div>
      <div v-if="email" class="init-user-finish__row">
        <span>{{ $t('userInfo.basic.fields.email') }}</span>
        <strong>{{ email }}</strong>
      </div>
    </div>
  </section>
</template>

<style scoped>
.init-user-finish {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 16px;
  padding: 20px 8px;
}

.init-user-finish__copy h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.init-user-finish__copy p {
  margin: 6px 0 0;
  font-size: 13.5px;
  color: var(--sm-muted);
}

.init-user-finish__summary {
  width: min(100%, 360px);
  display: grid;
  gap: 8px;
  padding: 14px 16px;
  border-radius: var(--sm-radius);
  background: rgba(var(--v-theme-surface-variant), 0.35);
  text-align: left;
}

.init-user-finish__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13.5px;
}

.init-user-finish__row span {
  color: var(--sm-muted);
}

.init-user-finish__row strong {
  color: rgb(var(--v-theme-on-surface));
  overflow-wrap: anywhere;
}
</style>
