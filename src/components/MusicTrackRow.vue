<script setup lang="ts">
import { computed } from 'vue';
import { Music2 } from '@lucide/vue';
import { fmtDuration, type Track } from '@/js/music';

const props = defineProps<{
  track: Track;
  active?: boolean;
}>();

const emit = defineEmits<{ play: [] }>();

const duration = computed(() => fmtDuration(props.track.duration));
const metaLine = computed(() => {
  const parts: string[] = [];
  if (props.track.artist) parts.push(props.track.artist);
  if (props.track.album) parts.push(props.track.album);
  return parts.join(' • ');
});
</script>

<template>
  <button
    class="trackRow"
    :class="{ active: props.active }"
    type="button"
    :aria-label="`Play ${props.track.title} by ${props.track.artist}`"
    @click="emit('play')"
  >
    <img
      v-if="props.track.artwork"
      class="cover"
      :src="props.track.artwork"
      alt=""
      loading="lazy"
      draggable="false"
    />
    <span v-else class="cover placeholder" aria-hidden="true">
      <Music2 />
    </span>
    <span class="body">
      <span class="titleLine">
        <span class="title">{{ props.track.title }}</span>
        <span v-if="props.track.explicit" class="explicit" title="Explicit">E</span>
      </span>
      <span class="meta">{{ metaLine }}</span>
    </span>
    <span v-if="duration" class="duration">{{ duration }}</span>
  </button>
</template>

<style scoped>
.trackRow {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
  min-height: 84px;
  box-sizing: border-box;
  padding: 16px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: var(--sg-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease-out, border-color 0.15s ease-out;
}

.trackRow:hover,
.trackRow:focus-within {
  background: var(--sg-surface-hover);
  border-color: var(--sg-border);
}

.trackRow:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: -2px;
}

.trackRow.active,
.trackRow.active:hover {
  background: color-mix(in srgb, var(--sg-accent) 14%, transparent);
  border-color: var(--sg-accent);
}

.cover {
  display: block;
  width: 52px;
  height: 52px;
  flex: 0 0 auto;
  border-radius: 12px;
  background: var(--sg-surface-raised);
  object-fit: cover;
}

.cover.placeholder {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--sg-text-muted);
}

.cover.placeholder :deep(svg) {
  width: 20px;
  height: 20px;
}

.body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.titleLine {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.title {
  overflow: hidden;
  color: var(--sg-text);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.explicit {
  flex: 0 0 auto;
  padding: 1.5px 4px;
  border: 1px solid var(--sg-text-muted);
  border-radius: 4px;
  color: var(--sg-text-muted);
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
}

.meta {
  overflow: hidden;
  color: var(--sg-text-muted);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.duration {
  flex: 0 0 auto;
  margin-left: auto;
  padding-left: 8px;
  color: var(--sg-text-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

@media (prefers-reduced-motion: reduce) {
  .trackRow {
    transition: none;
  }
}
</style>
