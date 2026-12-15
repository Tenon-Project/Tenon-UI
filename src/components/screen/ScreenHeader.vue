<template>
  <div class="tech-header d-flex align-center justify-space-between px-6 py-4 mb-4 z-10 position-relative">
    <div class="header-decoration left"></div>
    <div class="header-decoration right"></div>
    
    <div class="d-flex align-center z-10" style="width: 250px">
      <v-btn
        icon="mdi-logout"
        variant="text"
        color="cyan-lighten-2"
        class="mr-2 exit-btn"
        @click="$emit('back')"
      ></v-btn>
      <span class="text-caption text-cyan-lighten-3 tech-font" style="letter-spacing: 2px">{{ $t('screen.header.exit') }}</span>
    </div>
    
    <div class="d-flex align-center justify-center flex-grow-1 z-10 text-center">
      <div class="tech-title-wrapper">
        <h1 class="tech-title text-h4 font-weight-black text-white">SERVER<span class="text-cyan-accent-3">MANAGER</span> {{ $t('screen.header.engine') }}</h1>
        <div class="title-glow"></div>
      </div>
    </div>
    
    <div class="d-flex align-center justify-end z-10" style="width: 250px">
      <div class="tech-time d-flex align-center px-4 py-2">
        <v-icon icon="mdi-orbit" size="small" color="cyan-accent-3" class="mr-2 rotate-icon"></v-icon>
        <div class="text-body-2 font-weight-bold text-cyan-lighten-4 tech-font">{{ date || $t('screen.header.syncing') }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps({
  date: {
    type: String,
    required: true,
  }
})
defineEmits(['back'])
</script>

<style scoped>
.tech-header {
  background: linear-gradient(180deg, rgba(8, 15, 33, 0.9) 0%, rgba(13, 22, 45, 0) 100%);
  border-bottom: 2px solid rgba(0, 229, 255, 0.2);
  box-shadow: 0 10px 30px -10px rgba(0, 229, 255, 0.1);
  overflow: hidden;
}

.header-decoration {
  position: absolute;
  bottom: -2px;
  width: 300px;
  height: 2px;
  background: linear-gradient(90deg, transparent, #00e5ff, transparent);
}
.header-decoration.left { left: 10%; }
.header-decoration.right { right: 10%; }

.tech-title-wrapper {
  position: relative;
  display: inline-block;
}

.tech-title {
  letter-spacing: 4px;
  text-shadow: 0 0 20px rgba(0, 229, 255, 0.4);
  background: linear-gradient(180deg, #ffffff 20%, #a5d8ff 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.title-glow {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 120%;
  height: 60px;
  background: radial-gradient(ellipse at center, rgba(0, 229, 255, 0.15) 0%, transparent 70%);
  z-index: -1;
  pointer-events: none;
}

.tech-time {
  background: rgba(0, 229, 255, 0.05);
  border: 1px solid rgba(0, 229, 255, 0.2);
  border-radius: 4px;
  box-shadow: inset 0 0 15px rgba(0, 229, 255, 0.05);
}

.exit-btn {
  transition: transform var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1)), opacity var(--tenon-motion-duration-short, 150ms) var(--tenon-motion-ease-standard, cubic-bezier(0.25, 0.1, 0.25, 1));
}
.exit-btn:hover {
  transform: scale(1.1);
  background: rgba(0, 229, 255, 0.1);
}

.rotate-icon {
  animation: spin 8s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.z-10 {
  z-index: 10;
}
</style>
