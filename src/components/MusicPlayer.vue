<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import {
  Loader2,
  Minus,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from '@lucide/vue';
import {
  closePlayer,
  currentTrack,
  fmtDuration,
  music,
  next,
  playIndex,
  playerPos,
  prev,
  savePlayerPos,
  seek,
  toggleCollapse,
  togglePlay,
} from '@/js/music';

const track = computed(() => currentTrack());

const metaLine = computed(() => {
  const t = track.value;
  if (!t) return 'Pick a track to start listening';
  if (music.error) return music.error;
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

function onSeek(e: Event) {
  const value = Number((e.target as HTMLInputElement).value);
  if (Number.isFinite(value)) seek(value);
}

function retry() {
  if (music.index >= 0) playIndex(music.index);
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
    // Default anchor: bottom-right (matches velara).
    pos.left = clamp(window.innerWidth - w - 18, 8, window.innerWidth - w - 8);
    pos.top = clamp(window.innerHeight - h - 18, 8, window.innerHeight - h - 8);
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
          <span class="headerHandle">
            <Music2 class="headerIcon" aria-hidden="true" />
            <span class="headerLabel">Music</span>
          </span>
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
            <span class="coverWrap">
              <img
                v-if="track?.artwork"
                class="cover"
                :src="track.artwork"
                alt=""
                draggable="false"
              />
              <span v-else class="cover placeholder" aria-hidden="true">
                <Music2 />
              </span>
              <span v-if="music.loading" class="coverSpinner" aria-hidden="true">
                <Loader2 />
              </span>
            </span>
            <div class="nowInfo">
              <div class="nowTitle">{{ track ? track.title : 'Nothing playing' }}</div>
              <div class="nowMeta" :class="{ error: music.error }">
                {{ metaLine }}
              </div>
              <button
                v-if="music.error"
                class="retryLink"
                type="button"
                @click="retry"
              >
                Retry
              </button>
            </div>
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
            <span class="time">{{ fmtDuration(music.duration) || '0:00' }}</span>
          </div>

          <div class="controlsRow">
            <button
              class="ctrlBtn"
              type="button"
              aria-label="Previous track"
              title="Previous"
              @click="prev"
            >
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
            <button
              class="ctrlBtn"
              type="button"
              aria-label="Next track"
              title="Next"
              @click="next()"
            >
              <SkipForward aria-hidden="true" />
            </button>
          </div>
        </div>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.musicPlayer {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 1200;
  width: 360px;
  box-sizing: border-box;
  overflow: visible;
  border: 1px solid color-mix(in srgb, white 12%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--sg-page-bg) 90%, transparent);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  box-shadow: 0 18px 48px var(--sg-shadow-strong);
  padding: 12px;
  animation: playerIn 180ms ease-out;
}

@media (max-width: 480px) {
  .musicPlayer {
    width: min(360px, calc(100vw - 32px));
    right: 16px;
    bottom: 16px;
  }
}

.musicPlayer.collapsed {
  width: 48px;
  height: 48px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  box-shadow: none;
}

.musicPlayer.dragging {
  box-shadow: 0 24px 56px var(--sg-shadow-strong);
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
  border-radius: 999px;
  background: var(--sg-accent);
  color: var(--sg-page-bg);
  cursor: pointer;
  transition: transform 0.15s ease-out, opacity 0.15s ease-out;
}

.bubble:hover {
  transform: scale(1.06);
  opacity: 0.92;
}

.bubble:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.bubble :deep(svg) {
  width: 22px;
  height: 22px;
}

.playerHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.musicPlayer.dragging .playerHeader {
  cursor: grabbing;
}

.headerHandle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.headerIcon {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  color: var(--sg-text-muted);
}

.headerLabel {
  overflow: hidden;
  color: var(--sg-text);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.headerActions {
  display: flex;
  flex: 0 0 auto;
  gap: 4px;
}

.headerBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: 999px;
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
  outline: 2px solid var(--sg-accent);
  outline-offset: -2px;
}

.headerBtn :deep(svg) {
  width: 15px;
  height: 15px;
}

.playerBody {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.nowRow {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.coverWrap {
  position: relative;
  flex: 0 0 auto;
  width: 52px;
  height: 52px;
}

.cover {
  display: block;
  width: 52px;
  height: 52px;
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
  width: 22px;
  height: 22px;
}

.coverSpinner {
  position: absolute;
  inset: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: color-mix(in srgb, var(--sg-page-bg) 70%, transparent);
  color: var(--sg-text);
  pointer-events: none;
}

.coverSpinner :deep(svg) {
  width: 22px;
  height: 22px;
  animation: spin 0.9s linear infinite;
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
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nowMeta {
  overflow: hidden;
  color: var(--sg-text-muted);
  font-size: 11px;
  font-weight: 500;
  opacity: 0.72;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nowMeta.error {
  color: var(--sg-accent);
  opacity: 1;
}

.retryLink {
  align-self: flex-start;
  margin-top: 2px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--sg-accent);
  font-family: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.retryLink:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.progressRow {
  display: flex;
  align-items: center;
  gap: 8px;
}

.time {
  flex: 0 0 auto;
  min-width: 30px;
  color: var(--sg-text-muted);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.range {
  -webkit-appearance: none;
  appearance: none;
  flex: 1;
  min-width: 0;
  height: 16px;
  margin: 0;
  background: transparent;
  cursor: pointer;
}

.range:focus-visible {
  outline: 2px solid var(--sg-accent);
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
  gap: 8px;
}

.ctrlBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: 999px;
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
  outline: 2px solid var(--sg-accent);
  outline-offset: -2px;
}

.ctrlBtn :deep(svg) {
  width: 17px;
  height: 17px;
}

.playBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 42px;
  height: 42px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--sg-accent);
  color: var(--sg-page-bg);
  cursor: pointer;
  transition: background-color 0.15s ease-out, transform 0.15s ease-out, opacity 0.15s ease-out;
}

.playBtn:hover:not(:disabled) {
  transform: scale(1.05);
  opacity: 0.92;
}

.playBtn:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.playBtn:disabled {
  cursor: default;
  opacity: 0.6;
}

.playBtn :deep(svg) {
  width: 20px;
  height: 20px;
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

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .musicPlayer,
  .bubble,
  .headerBtn,
  .ctrlBtn,
  .playBtn,
  .coverSpinner :deep(svg) {
    animation: none;
    transition: none;
  }

  .bubble:hover,
  .playBtn:hover:not(:disabled) {
    transform: none;
  }
}
</style>
