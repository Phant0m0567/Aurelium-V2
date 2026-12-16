<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Check, Heart, ListPlus, Music2, Plus } from '@lucide/vue';
import {
  addToPlaylist,
  createPlaylist,
  fmtDuration,
  isLiked,
  music,
  toggleLike,
  trackKey,
  type Playlist,
  type Track,
} from '@/js/music';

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

const popoverOpen = ref(false);
const newName = ref('');

function togglePopover() {
  popoverOpen.value = !popoverOpen.value;
  if (popoverOpen.value) newName.value = '';
}

function playlistHas(playlist: Playlist): boolean {
  const key = trackKey(props.track);
  return playlist.tracks.some((t) => trackKey(t) === key);
}

function addTrackTo(playlist: Playlist) {
  addToPlaylist(playlist.id, props.track);
  popoverOpen.value = false;
}

function createAndAdd() {
  const name = newName.value.trim();
  if (!name) return;
  const playlist = createPlaylist(name);
  addToPlaylist(playlist.id, props.track);
  popoverOpen.value = false;
}

function onDocKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') popoverOpen.value = false;
}

watch(popoverOpen, (open) => {
  if (open) document.addEventListener('keydown', onDocKeydown);
  else document.removeEventListener('keydown', onDocKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocKeydown);
});
</script>

<template>
  <div class="trackRow" :class="{ active: props.active, actionsOpen: popoverOpen }">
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

    <div class="actions">
      <button
        class="iconBtn likeBtn"
        :class="{ liked: liked }"
        type="button"
        :aria-label="liked ? `Unlike ${props.track.title}` : `Like ${props.track.title}`"
        @click="toggleLike(props.track)"
      >
        <Heart aria-hidden="true" />
      </button>

      <div class="playlistPick">
        <button
          class="iconBtn"
          type="button"
          aria-label="Add to playlist"
          :aria-expanded="popoverOpen"
          @click="togglePopover"
        >
          <ListPlus aria-hidden="true" />
        </button>

        <template v-if="popoverOpen">
          <div class="backdrop" aria-hidden="true" @click="popoverOpen = false"></div>
          <div class="popover" role="menu" aria-label="Add to playlist">
            <p class="popoverTitle">Add to playlist</p>
            <div v-if="music.playlists.length" class="playlistList">
              <button
                v-for="p in music.playlists"
                :key="p.id"
                class="playlistItem"
                type="button"
                role="menuitem"
                @click="addTrackTo(p)"
              >
                <span class="playlistItemName">{{ p.name }}</span>
                <Check v-if="playlistHas(p)" class="check" aria-hidden="true" />
              </button>
            </div>
            <p v-else class="popoverHint">No playlists yet</p>
            <form class="newPlaylist" @submit.prevent="createAndAdd">
              <input
                v-model="newName"
                type="text"
                placeholder="New playlist"
                aria-label="New playlist name"
                autocomplete="off"
                @keydown.esc.stop.prevent="popoverOpen = false"
              />
              <button
                class="newBtn"
                type="submit"
                aria-label="Create playlist and add track"
                :disabled="!newName.trim()"
              >
                <Plus aria-hidden="true" />
              </button>
            </form>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.trackRow {
  position: relative;
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  min-height: 84px;
  box-sizing: border-box;
  padding: 0;
  border-radius: 12px;
  background: transparent;
  transition: background-color 0.15s ease-out;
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
  border: 1px solid transparent;
  border-radius: 12px;
  background: transparent;
  color: var(--sg-text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease-out, border-color 0.15s ease-out;
}

.rowMain:hover {
  background: var(--sg-surface-hover);
  border-color: var(--sg-border);
}

.trackRow.active .rowMain,
.trackRow.active .rowMain:hover {
  background: color-mix(in srgb, var(--sg-accent) 14%, transparent);
  border-color: var(--sg-accent);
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

.actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 2px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease-out;
}

.trackRow:hover .actions,
.trackRow:focus-within .actions,
.trackRow.actionsOpen .actions {
  opacity: 1;
  pointer-events: auto;
}

@media (hover: none) {
  .actions {
    opacity: 1;
    pointer-events: auto;
  }
}

.iconBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--sg-text-muted);
  cursor: pointer;
  transition: background-color 0.15s ease-out, color 0.15s ease-out;
}

.iconBtn:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.iconBtn:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: -2px;
}

.iconBtn :deep(svg) {
  width: 16px;
  height: 16px;
}

.likeBtn.liked {
  color: var(--sg-accent);
}

.likeBtn.liked :deep(svg) {
  fill: currentColor;
}

.playlistPick {
  position: relative;
  display: flex;
}

.backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: transparent;
}

.popover {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 41;
  box-sizing: border-box;
  width: 224px;
  padding: 8px;
  border: 1px solid var(--sg-border);
  border-radius: 12px;
  background: var(--sg-surface);
  box-shadow: 0 16px 36px var(--sg-shadow-strong);
  animation: popIn 130ms ease-out;
}

.popoverTitle {
  margin: 2px 6px 6px;
  color: var(--sg-text-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.playlistList {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 200px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--sg-surface-raised) transparent;
}

.playlistList::-webkit-scrollbar {
  width: 6px;
}

.playlistList::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: var(--sg-surface-raised);
}

.playlistList::-webkit-scrollbar-track {
  background: transparent;
}

.playlistItem {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 38px;
  box-sizing: border-box;
  padding: 6px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--sg-text);
  font-family: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease-out;
}

.playlistItem:hover,
.playlistItem:focus-visible {
  background: var(--sg-surface-hover);
  outline: none;
}

.playlistItemName {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.check {
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  color: var(--sg-accent);
}

.popoverHint {
  margin: 4px 6px;
  color: var(--sg-text-muted);
  font-size: 12.5px;
}

.newPlaylist {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--sg-border);
}

.newPlaylist input {
  flex: 1;
  min-width: 0;
  height: 38px;
  box-sizing: border-box;
  padding: 0 10px;
  border: 1px solid var(--sg-border);
  border-radius: 8px;
  background: var(--sg-page-bg);
  color: var(--sg-text);
  font-family: inherit;
  font-size: 13px;
}

.newPlaylist input:focus {
  outline: none;
  border-color: var(--sg-accent);
}

.newPlaylist input::placeholder {
  color: var(--sg-text-muted);
}

.newBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: var(--sg-accent);
  color: var(--sg-page-bg);
  cursor: pointer;
  transition: opacity 0.15s ease-out;
}

.newBtn:hover:not(:disabled) {
  opacity: 0.85;
}

.newBtn:focus-visible {
  outline: 2px solid var(--sg-accent);
  outline-offset: 2px;
}

.newBtn:disabled {
  cursor: default;
  opacity: 0.45;
}

.newBtn :deep(svg) {
  width: 16px;
  height: 16px;
}

@keyframes popIn {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .trackRow,
  .actions,
  .iconBtn,
  .playlistItem,
  .rowMain {
    transition: none;
  }

  .popover {
    animation: none;
  }
}
</style>
