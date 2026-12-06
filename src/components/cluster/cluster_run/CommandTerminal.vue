<template>
  <div class="terminal" ref="terminalRef">
    <v-overlay
      v-if="loading"
      class="align-center justify-center cursor-not-allowed substance"
      :model-value="true"
      contained
      persistent
      no-click-animation
    >
      <Loading v-if="loading"/>
    </v-overlay>
  </div>
</template>

<script setup lang="ts">
import "@xterm/xterm/css/xterm.css";
import {onMounted, ref, watch} from "vue";
import {initTerminal} from "@/scripts/utils/terminalUtil";
import Loading from "@/components/public/loading/Loading.vue";


const terminalRef = ref(null)
const terminal = ref()

const props = defineProps({
  command: {
    type: Array,
    default: () => {
      return []
    },
    required: true
  },
  loading: {
    type: Boolean,
    default: false
  },
  warning: {
    type: Boolean,
    default: false
  },
  warning_text: {
    type: String,
    default: ""
  },
  warning_click_callback: {
    type: Function,
    default: () => {
      return () => {
      }
    }
  }
})

onMounted(() => {
  terminal.value = initTerminal({
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
    fontSize: 13,
    lineHeight: 1.35,
    cursorBlink: false,
    scrollback: 5000,
  })
  terminal.value.open(terminalRef.value);
})

watch(() => props.command, () => {
  if (!terminal.value) return
  terminal.value.clear()
  if (props.command.length > 0) {
    for (let i = 0; i < props.command.length; i++) {
      terminal.value.writeln(props.command[i])
    }
  }
})

function writeLine(line: string): void {
  if (!terminal.value) return
  terminal.value.writeln(line)
}

function clearTerminal(): void {
  if (!terminal.value) return
  terminal.value.clear()
}

defineExpose({
  writeLine,
  clearTerminal,
})
</script>


<style scoped>
.terminal {
  position: relative;
  width: 100%;
  height: calc(100% - 38px);
  padding: 10px 12px;
}

.terminal :deep(.xterm) {
  height: 100%;
}

.terminal :deep(.xterm-viewport),
.terminal :deep(.xterm-screen) {
  border-radius: 0;
}
</style>
