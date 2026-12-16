<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import {
  Heart,
  Minus,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from '@lucide/vue';
import {
  closePlayer,
  currentTrack,
  cycleRepeat,
  fmtDuration,
  isLiked,
  music,
  next,
  playerPos,
  prev,
  savePlayerPos,
  seek,
  setVolume,
  toggleCollapse,
  toggleLike,
  toggleMute,
  togglePlay,
  toggleShuffle,
} from '@/js/music';

const track = computed(() => currentTrack());
const liked = computed(() => (track.value ? isLiked(track.value) : false));
const likeLabel = computed(() =>
  track.value
    ? liked.value
      ? `Unlike ${track.value.title}`
      : `Like ${track.value.title}`
    : 'Like track',
);
const metaLine = computed(() => {
  const t = track.value;
  if (!t) return 'Pick a track to start listening';
  const parts: string[] = [];
  if (t.artist) parts.push(t.artist);
  if (t.album) parts.push(t.album);
  return parts.join(' • ');
});

const seekMax = computed(() =>
  Number.isFinite(music.duration) && music.duration > 0 ? music.duration : 0,
);
const seekValue = computed(() =>
  seekMax.value > 0 ? Math.min(music.currentTime, seekMax.value) : 0,
);
const seekFill = computed(() => {
  if (seekMax.value <= 0) return '0%';
  const pct = Math.min(100, Math.max(0, (music.currentTime / seekMax.value) * 100));
  return `${pct.toFixed(1)}%`;
});
const volumeValue = computed(() => (music.muted ? 0 : music.volume));
const volumeFill = computed(() => `${(volumeValue.value * 100).toFixed(0)}%`);

function onSeek(e: Event) {
  const value = Number((e.target as HTMLInputElement).value);
  if (Number.isFinite(value)) seek(value);
}

function onVolume(e: Event) {
  const value = Number((e.target as HTMLInputElement).value);
  if (Number.isFinite(value)) setVolume(value);
}

function onLike() {
  if (track.value) toggleLike(track.value);
}

/* ----------------------------- dragging ----------------------------- */

const panel = ref<HTMLElement | null>(null);
const pos = reactive({ left: -1, top: -1 });
const dragging = ref(false);

const ready = computed(() => pos.left >= 0 && pos.top >= 0);
const posStyle = computed(() => {
  if (!ready.value) return {};
  return { left: `${pos.left}px`, top: `${pos.top}px`, right: 'auto', bottom: 'auto' };
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function clampToViewport() {
  const el = panel.value;
  if (!el || pos.left < 0 || pos.top < 0) return;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  pos.left = clamp(pos.left, 8, window.innerWidth - w - 8);
  pos.top = clamp(pos.top, 8, window.innerHeight - h - 8);
}

async function initPosition() {
  await nextTick();
  const el = panel.value;
  if (!el || pos.left >= 0) return;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const saved = playerPos();
  if (saved) {
    pos.left = clamp(saved.left, 8, window.innerWidth - w - 8);
    pos.top = clamp(saved.top, 8, window.innerHeight - h - 8);
  } else {
    pos.left = clamp(window.innerWidth - w - 16, 8, window.innerWidth - w - 8);
    pos.top = clamp(window.innerHeight - h - 16, 8, window.innerHeight - h - 8);
  }
}

function onResize() {
  clampToViewport();
}

let drag: {
  pointerId: number;
  startX: number;
  startY: number;
  baseLeft: number;
  baseTop: number;
} | null = null;

function onHeaderPointerDown(e: PointerEvent) {
  if ((e.target as HTMLElement).closest('button')) return;
  if (pos.left < 0 || pos.top < 0) return;
  drag = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    baseLeft: pos.left,
    baseTop: pos.top,
  };
  dragging.value = true;
  const header = e.currentTarget as HTMLElement;
  try {
    header.setPointerCapture(e.pointerId);
  } catch {}
}

function onHeaderPointerMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const el = panel.value;
  if (!el) return;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  pos.left = clamp(drag.baseLeft + (e.clientX - drag.startX), 8, window.innerWidth - w - 8);
  pos.top = clamp(drag.baseTop + (e.clientY - drag.startY), 8, window.innerHeight - h - 8);
}

function onHeaderPointerUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  drag = null;
  dragging.value = false;
  if (ready.value) savePlayerPos({ left: pos.left, top: pos.top });
}

onMounted(() => {
  void initPosition();
  window.addEventListener('resize', onResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
});

watch(
  () => music.playerCollapsed,
  () => {
    void nextTick().then(clampToViewport);
  },
);
</script>

<template>
  <Teleport to="body">
    <div
      v-if="music.playerOpen"
      ref="panel"
      class="musicPlayer"
      :class="{ collapsed: music.playerCollapsed, dragging }"
      :style="posStyle"
      role="complementary"
      aria-label="Music player"
    >
      <button
        v-if="music.playerCollapsed"
        class="bubble"
        type="button"
        aria-label="Open music player"
        @click="toggleCollapse"
      >
        <Music2 aria-hidden="true" />
      </button>

      <template v-else>
        <header
          class="playerHeader"
          @pointerdown="onHeaderPointerDown"
          @pointermove="onHeaderPointerMove"
          @pointerup="onHeaderPointerUp"
          @pointercancel="onHeaderPointerUp"
        >
          <Music2 class="headerIcon" aria-hidden="true" />
          <span class="headerLabel">Music</span>
          <span class="headerActions">
            <button
              class="headerBtn"
              type="button"
              aria-label="Collapse player"
              title="Collapse"
              @click="toggleCollapse"
            >
              <Minus aria-hidden="true" />
            </button>
            <button
              class="headerBtn"
              type="button"
              aria-label="Close player"
              title="Close"
              @click="closePlayer"
            >
              <X aria-hidden="true" />
            </button>
          </span>
        </header>

        <div class="playerBody">
          <div class="nowRow">
            <img v-if="track?.artwork" class="cover" :src="track.artwork" alt="" draggable="false" />
            <span v-else class="cover placeholder" aria-hidden="true">
              <Music2 />
            </span>
            <div class="nowInfo">
              <div class="nowTitle">{{ track ? track.title : 'Nothing playing' }}</div>
              <div class="nowMeta">{{ metaLine }}</div>
            </div>
            <span v-if="music.isPreview" class="previewChip">30s preview</span>
            <button
              class="actionBtn"
              :class="{ liked: liked }"
              type="button"
              :aria-label="likeLabel"
              :disabled="!track"
              @click="onLike"
            >
              <Heart aria-hidden="true" />
            </button>
          </div>

          <div class="progressRow">
            <span class="time">{{ fmtDuration(music.currentTime) || '0:00' }}</span>
            <input
              class="range seek"
              :style="{ '--fill': seekFill }"
              type="range"
              min="0"
              :max="seekMax || 1"
              step="0.1"
              :value="seekValue"
              :disabled="!seekMax"
              aria-label="Seek"
              @input="onSeek"
            />
            <span class="time">{{ fmtDuration(music.duration) || '-:--' }}</span>
          </div>

          <div class="controlsRow">
            <button
              class="ctrlBtn"
              :class="{ on: music.shuffle }"
              type="button"
              aria-label="Shuffle"
              :aria-pressed="music.shuffle"
              title="Shuffle"
              @click="toggleShuffle"
            >
              <Shuffle aria-hidden="true" />
            </button>
            <button class="ctrlBtn" type="button" aria-label="Previous track" title="Previous" @click="prev">
              <SkipBack aria-hidden="true" />
            </button>
            <button
              class="playBtn"
              type="button"
              :aria-label="music.playing ? 'Pause' : 'Play'"
              :disabled="music.loading"
              @click="togglePlay"
            >
              <Pause v-if="music.playing" aria-hidden="true" />
              <Play v-else aria-hidden="true" />
            </button>
            <button class="ctrlBtn" type="button" aria-label="Next track" title="Next" @click="next()">
              <SkipForward aria-hidden="true" />
            </button>
            <button
              class="ctrlBtn"
              :class="{ on: music.repeat !== 'off' }"
              type="button"
              :aria-label="`Repeat: ${music.repeat}`"
              :aria-pressed="music.repeat !== 'off'"
              title="Repeat"
              @click="cycleRepeat"
            >
              <Repeat1 v-if="music.repeat === 'one'" aria-hidden="true" />
              <Repeat v-else aria-hidden="true" />
            </button>
          </div>

          <div class="volumeRow">
            <button
              class="ctrlBtn"
              type="button"
              :aria-label="music.muted ? 'Unmute' : 'Mute'"
              :title="music.muted ? 'Unmute' : 'Mute'"
              @click="toggleMute"
            >
              <VolumeX v-if="music.muted || music.volume === 0" aria-hidden="true" />
              <Volume2 v-else aria-hidden="true" />
            </button>
            <input
              class="range volume"
              :style="{ '--fill': volumeFill }"
              type="range"
              min="0"
              max="1"
              step="0.01"
              :value="volumeValue"
              aria-label="Volume"
              @input="onVolume"
            />
          </div>

          <p v-if="music.error" class="playerError" role="alert">{{ music.error }}</p>
          <p v-else-if="music.loading" class="playerStatus" role="status">Loading…</p>
        </div>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.musicPlayer {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 60;
  width: min(340px, calc(100vw - 16px));
  box-sizing: border-box;
  overflow: hidden;
  border: 1px solid var(--sg-border);
  border-radius: 14px;
  background: var(--sg-surface);
  box-shadow: 0 18px 40px var(--sg-shadow-strong);
  animation: playerIn 180ms ease-out;
}

.musicPlayer.collapsed {
  width: 48px;
  height: 48px;
  border-radius: 999px;
}

.musicPlayer.dragging {
  box-shadow: 0 24px 48px var(--sg-shadow-strong);
  user-select: none;
}

.bubble {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--sg-text);
  cursor: pointer;
  transition: color 0.15s ease-out, transform 0.15s ease-out;
}

.bubble:hover {
  color: var(--sg-accent-light);
  transform: scale(1.05);
}

.bubble:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
}

.bubble :deep(svg) {
  width: 20px;
  height: 20px;
}

.playerHeader {
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  padding: 6px 6px 6px 12px;
  border-bottom: 1px solid var(--sg-border);
  background: var(--sg-surface-raised);
  cursor: grab;
  touch-action: none;
}

.musicPlayer.dragging .playerHeader {
  cursor: grabbing;
}

.headerIcon {
  flex: 0 0 auto;
  width: 15px;
  height: 15px;
  color: var(--sg-text-muted);
}

.headerLabel {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--sg-text);
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.headerActions {
  display: flex;
  flex: 0 0 auto;
  gap: 2px;
}

.headerBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--sg-text-muted);
  cursor: pointer;
  transition: background-color 0.15s ease-out, color 0.15s ease-out;
}

.headerBtn:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.headerBtn:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: -2px;
}

.headerBtn :deep(svg) {
  width: 16px;
  height: 16px;
}

.playerBody {
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
  padding: 12px;
}

.nowRow {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.cover {
  display: block;
  width: 48px;
  height: 48px;
  flex: 0 0 auto;
  border-radius: 8px;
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

.nowInfo {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.nowTitle {
  overflow: hidden;
  color: var(--sg-text);
  font-size: 13.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nowMeta {
  overflow: hidden;
  color: var(--sg-text-muted);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.previewChip {
  flex: 0 0 auto;
  padding: 3px 8px;
  border: 1px solid var(--sg-border);
  border-radius: 999px;
  background: var(--sg-surface-raised);
  color: var(--sg-text-muted);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.actionBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--sg-text-muted);
  cursor: pointer;
  transition: background-color 0.15s ease-out, color 0.15s ease-out;
}

.actionBtn:hover:not(:disabled) {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.actionBtn:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: -2px;
}

.actionBtn:disabled {
  cursor: default;
  opacity: 0.4;
}

.actionBtn :deep(svg) {
  width: 17px;
  height: 17px;
}

.actionBtn.liked {
  color: var(--sg-accent-light);
}

.actionBtn.liked :deep(svg) {
  fill: currentColor;
}

.progressRow,
.volumeRow {
  display: flex;
  align-items: center;
  gap: 8px;
}

.time {
  flex: 0 0 auto;
  min-width: 34px;
  color: var(--sg-text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.range {
  -webkit-appearance: none;
  appearance: none;
  flex: 1;
  min-width: 0;
  height: 18px;
  margin: 0;
  background: transparent;
  cursor: pointer;
}

.range:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
  border-radius: 999px;
}

.range:disabled {
  cursor: default;
  opacity: 0.5;
}

.range::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--sg-accent) var(--fill, 0%),
    var(--sg-surface-raised) var(--fill, 0%)
  );
}

.range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 12px;
  height: 12px;
  margin-top: -4px;
  border: 0;
  border-radius: 999px;
  background: var(--sg-accent);
}

.range::-moz-range-track {
  height: 4px;
  border-radius: 999px;
  background: var(--sg-surface-raised);
}

.range::-moz-range-progress {
  height: 4px;
  border-radius: 999px;
  background: var(--sg-accent);
}

.range::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border: 0;
  border-radius: 999px;
  background: var(--sg-accent);
}

.controlsRow {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.ctrlBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--sg-text-muted);
  cursor: pointer;
  transition: background-color 0.15s ease-out, color 0.15s ease-out;
}

.ctrlBtn:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.ctrlBtn:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: -2px;
}

.ctrlBtn.on {
  color: var(--sg-accent-light);
}

.ctrlBtn :deep(svg) {
  width: 18px;
  height: 18px;
}

.volumeRow .ctrlBtn {
  width: 36px;
  height: 36px;
}

.volumeRow .ctrlBtn :deep(svg) {
  width: 16px;
  height: 16px;
}

.playBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 52px;
  height: 52px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--sg-accent);
  color: var(--sg-page-bg);
  cursor: pointer;
  transition: background-color 0.15s ease-out, transform 0.15s ease-out, opacity 0.15s ease-out;
}

.playBtn:hover:not(:disabled) {
  background: var(--sg-accent-light);
  transform: scale(1.04);
}

.playBtn:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
}

.playBtn:disabled {
  cursor: default;
  opacity: 0.6;
}

.playBtn :deep(svg) {
  width: 22px;
  height: 22px;
}

.playerError {
  margin: 0;
  color: var(--sg-accent-light);
  font-size: 12px;
  text-align: center;
}

.playerStatus {
  margin: 0;
  color: var(--sg-text-muted);
  font-size: 12px;
  text-align: center;
}

@keyframes playerIn {
  from {
    opacity: 0;
    transform: translateY(8px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .musicPlayer,
  .bubble,
  .headerBtn,
  .ctrlBtn,
  .playBtn,
  .actionBtn {
    animation: none;
    transition: none;
  }

  .bubble:hover,
  .playBtn:hover:not(:disabled) {
    transform: none;
  }
}
</style>
