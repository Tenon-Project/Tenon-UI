<script setup lang="ts">
import NotData from '@/components/emptyState/notData.vue'

interface GroupRow {
  group_id: number
  group_name: string
  group_leader?: string
}

withDefaults(defineProps<{
  value: GroupRow[]
  canEdit?: boolean
}>(), {
  canEdit: false,
})

defineEmits<{
  (event: 'action:del', groupId: number): void
  (event: 'action:edit', groupId: number): void
  (event: 'action:show_info', groupId: number): void
}>()
</script>

<template>
  <v-table v-if="value.length > 0">
    <thead>
      <tr>
        <th class="text-left">ID</th>
        <th class="text-left">{{ $t('cluster.group.name') }}</th>
        <th class="text-left">{{ $t('cluster.group.owner') }}</th>
        <th class="text-left">{{ $t('common.fields.actions') }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="item in value" :key="item.group_id">
        <td>{{ item.group_id }}</td>
        <td>{{ item.group_name }}</td>
        <td>{{ item.group_leader }}</td>
        <td class="action">
          <v-btn
            v-if="canEdit"
            variant="text"
            color="primary"
            @click="$emit('action:edit', item.group_id)"
          >
            {{ $t('cluster.group.edit') }}
          </v-btn>
          <v-btn variant="text" color="info" @click="$emit('action:show_info', item.group_id)">
            {{ $t('cluster.group.details') }}
          </v-btn>
          <v-btn
            v-if="canEdit"
            variant="text"
            color="error"
            @click="$emit('action:del', item.group_id)"
          >
            {{ $t('common.actions.delete') }}
          </v-btn>
        </td>
      </tr>
    </tbody>
  </v-table>
  <not-data illustration="no-clusters" v-else />
</template>
