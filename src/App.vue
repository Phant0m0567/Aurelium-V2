<script setup lang="ts">
import ParticleBackground from '@/components/ParticleBackground.vue';
import Sidebar from '@/components/Sidebar.vue';
import MusicPlayer from '@/components/MusicPlayer.vue';
import { RouterView } from 'vue-router';
</script>

<template>
  <ParticleBackground class="bg"/>
  <div class="app-shell">
    <Sidebar />
    <main class="app-content">
      <RouterView />
    </main>
    <MusicPlayer />
  </div>
</template>
<style scoped>
:global(:root) {
  --sg-page-bg: #050508;
  --sg-surface: #1a1a1a;
  --sg-surface-raised: #313131;
  --sg-surface-hover: #3c3c3c;
  --sg-border: #333333;
  --sg-accent: #c0c0c0;
  --sg-accent-soft: #f4f7fc;
  --sg-accent-light: #f4f7fc;
  --sg-text: #f4f7fc;
  --sg-text-soft: #f4f7fc;
  --sg-text-muted: #8a8d9e;
  --sg-shadow-soft: #161515;
  --sg-shadow-strong: #121110;
}

:global(body) {
  margin: 0;
  font-family: 'Inter', sans-serif;
  color: var(--sg-text);
}

.bg {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
  background-color: var(--sg-page-bg);
}

.app-shell {
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
}

.app-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

@media (min-width: 768px) {
  .app-shell {
    flex-direction: row;
  }
}
</style>