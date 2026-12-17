<script setup lang="ts">
import { computed } from 'vue';
import {
  Loader2,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
} from '@lucide/vue';
import {
  currentTrack,
  fmtDuration,
  music,
  next,
  prev,
  seek,
  setVolume,
  togglePlay,
} from '@/js/music';

const track = computed(() => currentTrack());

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

function onSeek(e: Event) {
  const value = Number((e.target as HTMLInputElement).value);
  if (Number.isFinite(value)) seek(value);
}

const volFill = computed(() => `${Math.round(music.volume * 100)}%`);

function onVolume(e: Event) {
  const value = Number((e.target as HTMLInputElement).value);
  if (Number.isFinite(value)) setVolume(value);
}
</script>

<template>
  <div
    v-if="music.playerOpen"
    class="musicPlayer"
    role="complementary"
    aria-label="Music player"
  >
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
        <div class="nowMeta">{{ metaLine }}</div>
      </div>
    </div>

    <div class="playerCenter">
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
          <Play v-else class="playIcon" aria-hidden="true" />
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

    <div class="volumeRow">
      <Volume2 class="volIcon" aria-hidden="true" />
      <input
        class="range vol"
        :style="{ '--fill': volFill }"
        type="range"
        min="0"
        max="1"
        step="0.01"
        :value="music.volume"
        aria-label="Volume"
        @input="onVolume"
      />
    </div>
  </div>
</template>

<style scoped>
.musicPlayer {
  position: absolute;
  left: clamp(12px, 2.5vw, 28px);
  right: clamp(12px, 2.5vw, 28px);
  bottom: calc(env(safe-area-inset-bottom, 0px) + 14px);
  z-index: 30;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  grid-template-areas: 'now center vol';
  align-items: center;
  gap: 18px;
  box-sizing: border-box;
  padding: 12px 18px;
  border: 1px solid var(--sg-border);
  border-radius: 14px;
  background: var(--sg-surface);
  box-shadow:
    0 18px 48px var(--sg-shadow-strong),
    0 4px 14px rgba(0, 0, 0, 0.35);
  animation: playerIn 220ms ease-out;
}

.nowRow {
  grid-area: now;
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.playerCenter {
  grid-area: center;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: min(46vw, 440px);
}

.volumeRow {
  grid-area: vol;
  display: flex;
  align-items: center;
  justify-self: end;
  gap: 8px;
  width: clamp(96px, 13vw, 160px);
}

.volIcon {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  color: var(--sg-text-muted);
}

.vol {
  flex: 1;
  min-width: 0;
}

.coverWrap {
  position: relative;
  flex: 0 0 auto;
  width: 56px;
  height: 56px;
}

.cover {
  display: block;
  width: 56px;
  height: 56px;
  border-radius: 8px;
  background: var(--sg-surface-raised);
  object-fit: cover;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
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
  border-radius: 8px;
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
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nowMeta {
  overflow: hidden;
  color: var(--sg-text-muted);
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.controlsRow {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 18px;
}

.ctrlBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--sg-text-muted);
  cursor: pointer;
  transition: color 0.15s ease-out, transform 0.15s ease-out;
}

.ctrlBtn:hover {
  color: var(--sg-text);
  transform: scale(1.06);
}

.ctrlBtn:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: -2px;
}

.ctrlBtn :deep(svg) {
  width: 16px;
  height: 16px;
}

.playBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--sg-accent);
  color: var(--sg-page-bg);
  cursor: pointer;
  transition: transform 0.15s ease-out, opacity 0.15s ease-out;
}

.playBtn:hover:not(:disabled) {
  transform: scale(1.07);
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
  width: 18px;
  height: 18px;
}

.playBtn :deep(.playIcon) {
  transform: translateX(1px);
}

.progressRow {
  display: flex;
  align-items: center;
  gap: 10px;
}

.time {
  flex: 0 0 auto;
  min-width: 36px;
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
  height: 12px;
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
    var(--sg-surface-hover) var(--fill, 0%)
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
  transform: scale(0);
  transition: transform 0.12s ease-out;
}

.range:hover::-webkit-slider-thumb,
.range:active::-webkit-slider-thumb,
.range:focus-visible::-webkit-slider-thumb {
  transform: scale(1);
}

.range::-moz-range-track {
  height: 4px;
  border-radius: 999px;
  background: var(--sg-surface-hover);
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
  transform: scale(0);
  transition: transform 0.12s ease-out;
}

.range:hover::-moz-range-thumb,
.range:active::-moz-range-thumb,
.range:focus-visible::-moz-range-thumb {
  transform: scale(1);
}

@media (max-width: 767.98px) {
  .musicPlayer {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'now'
      'center';
    row-gap: 10px;
    gap: 10px;
    padding: 12px 14px;
  }

  .playerCenter {
    width: 100%;
  }

  .volumeRow {
    display: none;
  }
}

@keyframes playerIn {
  from {
    opacity: 0;
    transform: translateY(12px);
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
  .ctrlBtn,
  .playBtn,
  .coverSpinner :deep(svg),
  .range::-webkit-slider-thumb,
  .range::-moz-range-thumb {
    animation: none;
    transition: none;
  }

  .ctrlBtn:hover,
  .playBtn:hover:not(:disabled) {
    transform: none;
  }

  .range::-webkit-slider-thumb,
  .range::-moz-range-thumb {
    transform: scale(1);
  }
}
</style>
