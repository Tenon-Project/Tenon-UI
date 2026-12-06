<script lang="ts">
// @ts-nocheck
import { defineComponent } from 'vue'
import Time_range_selection from "@/components/input/timeRangeSelection.vue";
import SelectUser from "@/components/input/selectUser.vue";
import users from "@/shared/api/users";
import dialogs from "@/scripts/utils/dialogs";

export default defineComponent({
  name: "node_group_use_rules",
  computed: {
    users() {
      return users
    }
  },
  props: {
    rules: {
      type: Array,
      required: true
    },
    ruleErrors: {
      type: Array,
      required: false,
      default: () => []
    }
  },
  components: {SelectUser, Time_range_selection},
  data: () => {
    return {
      rulesLimitError: ''
    }
  },
  methods: {
    addRule() {
      if (this.rules.length < 10) {
        this.rulesLimitError = ''
        this.rules.push({
          users: [],
          week: [],
          start_time: "",
          end_time: ""
        })
      } else {
        this.rulesLimitError = this.$t('common.rules.maxRules')
      }
    },
    delRule() {
      if (this.rules.length > 0) {
        this.rulesLimitError = ''
        dialogs.confirm(this.$t('common.rules.deleteConfirmTitle'), this.$t('common.rules.deleteConfirmText'), "warning").then(value => {
          if (value) {
            this.rules.pop()
          }
        })
      } else {
        this.rulesLimitError = this.$t('common.rules.noRules')
      }
    },
    fieldErrors(index, field) {
      return this.ruleErrors[index]?.[field] || []
    },
    clearRuleError(index, field) {
      if (this.ruleErrors[index]?.[field]) {
        this.ruleErrors[index][field] = []
      }
    },
    updateRuleUsers(rule, index, select) {
      rule.users = select
      this.clearRuleError(index, 'users')
    },
    updateRuleWeek(rule, index, value) {
      rule.week = value
      this.clearRuleError(index, 'week')
    },
    updateStartTime(rule, index, value) {
      rule.start_time = value
      this.clearRuleError(index, 'start_time')
    },
    updateEndTime(rule, index, value) {
      rule.end_time = value
      this.clearRuleError(index, 'end_time')
    }
  }
})
</script>

<template>
  <v-card>
    <v-card-text>
      <v-card class="pa-3 rule" v-for="(rule, index) in rules" :key="rule">
        <p class="rule-title">{{ $t('common.rules.title', {index: index + 1}) }}</p>
        <select-user
          class="mb-3"
          required
          :label="$t('common.rules.user')"
          :value="rule.users"
          :error-messages="fieldErrors(index, 'users')"
          multiple
          @update:select_user="select => updateRuleUsers(rule, index, select)"
        />
        <v-select
          class="mb-3"
          required
          density="comfortable"
          hide-details="auto"
          :label="$t('common.rules.period')"
          :model-value="rule.week"
          :items="[
              {title: $t('common.weekdays.monday'), value: 'monday'},
              {title: $t('common.weekdays.tuesday'), value: 'tuesday'},
              {title: $t('common.weekdays.wednesday'), value: 'wednesday'},
              {title: $t('common.weekdays.thursday'), value: 'thursday'},
              {title: $t('common.weekdays.friday'), value: 'friday'},
              {title: $t('common.weekdays.saturday'), value: 'saturday'},
              {title: $t('common.weekdays.sunday'), value: 'sunday'},
            ]"
          multiple
          :error-messages="fieldErrors(index, 'week')"
          @update:model-value="value => updateRuleWeek(rule, index, value)"
        />
        <time_range_selection
          required
          :start_time="rule.start_time"
          :end_time="rule.end_time"
          :start-error-messages="fieldErrors(index, 'start_time')"
          :end-error-messages="fieldErrors(index, 'end_time')"
          @update:start_time="value => updateStartTime(rule, index, value)"
          @update:end_time="value => updateEndTime(rule, index, value)"
        />
      </v-card>
    </v-card-text>
    <v-card-actions>
      <v-btn color="primary" @click="addRule">
        <v-icon icon="mdi:mdi-plus"/>
        {{ $t('common.rules.add') }}
      </v-btn>
      <v-btn color="error" @click="delRule">
        <v-icon icon="mdi:mdi-plus"/>
        {{ $t('common.rules.delete') }}
      </v-btn>
    </v-card-actions>
    <v-card-text v-if="rulesLimitError" class="pt-0">
      <div class="text-error text-caption">{{ rulesLimitError }}</div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.rule:not(:last-child) {
  margin-bottom: 15px;
}

.rule-title {
  margin-bottom: 10px;
  font-size: 18px;
}
</style>
