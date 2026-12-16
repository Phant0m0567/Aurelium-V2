<script setup lang="ts">
import { computed } from 'vue';
import { Heart, Music2 } from '@lucide/vue';
import { fmtDuration, isLiked, toggleLike, type Track } from '@/js/music';

const props = defineProps<{
  track: Track;
  active?: boolean;
}>();

const emit = defineEmits<{ play: [] }>();

const liked = computed(() => isLiked(props.track));
const duration = computed(() => fmtDuration(props.track.duration));
const metaLine = computed(() => {
  const parts: string[] = [];
  if (props.track.artist) parts.push(props.track.artist);
  if (props.track.album) parts.push(props.track.album);
  return parts.join(' • ');
});
</script>

<template>
  <div class="trackRow" :class="{ active: props.active }">
    <button
      class="rowMain"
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

    <button
      class="iconBtn likeBtn"
      :class="{ liked: liked }"
      type="button"
      :aria-label="liked ? `Unlike ${props.track.title}` : `Like ${props.track.title}`"
      :aria-pressed="liked"
      @click="toggleLike(props.track)"
    >
      <Heart aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.trackRow {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: 2px;
  min-width: 0;
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  transition: background-color 0.15s ease-out, border-color 0.15s ease-out;
}

/* Row hover now spans the whole card, including the like button. */
.trackRow:hover,
.trackRow:focus-within {
  background: var(--sg-surface-hover);
  border-color: var(--sg-border);
}

.trackRow.active,
.trackRow.active:hover {
  background: color-mix(in srgb, var(--sg-accent) 14%, transparent);
  border-color: var(--sg-accent);
}

.rowMain {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 16px;
  min-width: 0;
  min-height: 84px;
  box-sizing: border-box;
  padding: 16px;
  border: 0;
  border-radius: 11px 0 0 11px;
  background: transparent;
  color: var(--sg-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.rowMain:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: -2px;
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

/* Like button — always visible, part of the row hover surface. */
.iconBtn {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 44px;
  min-height: 84px;
  padding: 0;
  border: 0;
  border-radius: 0 11px 11px 0;
  background: transparent;
  color: var(--sg-text-muted);
  cursor: pointer;
  transition: color 0.15s ease-out, background-color 0.15s ease-out;
}

.iconBtn :deep(svg) {
  width: 17px;
  height: 17px;
  transition: transform 0.15s ease-out;
}

/* The like button lights up when the row is hovered… */
.trackRow:hover .iconBtn,
.trackRow:focus-within .iconBtn {
  color: var(--sg-text);
}

/* …and gets a stronger fill when hovered directly. */
.trackRow .iconBtn:hover {
  color: var(--sg-accent);
  background: color-mix(in srgb, var(--sg-accent) 16%, transparent);
}

.iconBtn:hover :deep(svg) {
  transform: scale(1.12);
}

.iconBtn:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: -2px;
}

.likeBtn.liked {
  color: var(--sg-accent);
}

.likeBtn.liked :deep(svg) {
  fill: currentColor;
}

@media (prefers-reduced-motion: reduce) {
  .trackRow,
  .iconBtn,
  .iconBtn :deep(svg) {
    transition: none;
  }

  .iconBtn:hover :deep(svg) {
    transform: none;
  }
}
</style>
