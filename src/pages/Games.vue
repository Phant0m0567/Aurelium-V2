<script lang="ts">
let luminEl: HTMLElement | null = null;
let luminReady: Promise<void> | null = null;
</script>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { ArrowLeft, Gamepad2, Maximize, RefreshCw } from '@lucide/vue';

const LUMIN_SRC = 'https://cdn.jsdelivr.net/gh/luminsdk/script@latest/lumin.min.js';

type LuminApi = {
  init: (config: Record<string, unknown>) => Promise<void>;
  getGameUrl: (gameId: string) => Promise<{ url: string }>;
  endGame: () => void;
  destroy: () => void;
};

type Game = {
  id: string;
  name: string;
  image: string;
};

const win = window as unknown as { Lumin?: LuminApi };

const SHADOW_CSS = `
:host {
  font-family: inherit;
  background: transparent;
  border-radius: 0;
}
.lumin-root {
  padding: 0;
}
.lumin-header {
  margin-bottom: 14px;
}
.lumin-search {
  height: 48px;
  padding: 0 18px;
  border-radius: 14px;
  font-family: inherit;
  font-size: 16px;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.22);
  transition: border-color 0.15s, box-shadow 0.15s;
}
.lumin-search:focus {
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--sg-accent) 28%, transparent),
    0 6px 16px rgba(0, 0, 0, 0.22);
}
.lumin-btn {
  height: 48px;
  padding: 0 20px;
  border-radius: 12px;
  font-family: inherit;
  font-size: 15px;
  font-weight: 600;
}
.lumin-cat {
  font-family: inherit;
}
.lumin-cat:hover:not(.active) {
  background: var(--sg-surface-hover);
  border-color: var(--sg-surface-hover);
}
.lumin-grid {
  gap: 12px;
}
.lumin-card {
  border: 2px solid var(--sg-border);
  border-radius: 12px;
  transition: transform 0.16s ease-out, border-color 0.16s ease-out, box-shadow 0.16s ease-out;
}
.lumin-card:hover,
.lumin-card:focus-visible {
  transform: translateY(-3px) scale(1.03);
  border-color: var(--sg-accent);
  box-shadow: 0 10px 22px var(--sg-shadow-strong);
  outline: none;
}
.lumin-card-overlay {
  background: linear-gradient(to top, rgb(8 6 22 / 90%) 0%, rgb(8 6 22 / 0%) 60%);
}
.lumin-card-title {
  font-size: 12px;
}
.lumin-skeleton {
  border-radius: 12px;
}
.lumin-page-btn {
  padding: 8px 16px;
  border-radius: 8px;
  font-family: inherit;
}
.lumin-page-btn:hover:not(.active):not(:disabled) {
  background: var(--sg-surface-hover);
  border-color: var(--sg-surface-hover);
}
@media (prefers-reduced-motion: reduce) {
  .lumin-card { transition: none; }
  .lumin-card:hover, .lumin-card:focus-visible { transform: none; }
}
`;

const slot = ref<HTMLElement | null>(null);
const error = ref('');

const playing = ref<Game | null>(null);
const playUrl = ref('');
const playLoading = ref(false);
const playError = ref(false);
const iframeKey = ref(0);
const windowEl = ref<HTMLElement | null>(null);

let loadWatchdog: number | undefined;

function loadLumin() {
  if (win.Lumin) return Promise.resolve(win.Lumin);
  return new Promise<LuminApi>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>('script[data-lumin]');
    if (!script) {
      script = document.createElement('script');
      script.src = LUMIN_SRC;
      script.async = true;
      script.dataset.lumin = '';
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => (win.Lumin ? resolve(win.Lumin) : reject(new Error('no Lumin'))));
    script.addEventListener('error', () => reject(new Error('script failed')));
  });
}

function themeShadow(el: HTMLElement) {
  const root = el.shadowRoot;
  if (!root || root.querySelector('style[data-sg]')) return;
  const style = document.createElement('style');
  style.dataset.sg = '';
  style.textContent = SHADOW_CSS;
  root.appendChild(style);
}

function startLumin(el: HTMLElement) {
  return loadLumin()
    .then((lumin) =>
      lumin.init({
        container: el,
        theme: 'dark',
        columns: 8,
        rows: 4,
        gamesPerPage: 10000,
        onError: (err: Error) => console.error('lumin:', err),
      }),
    )
    .then(() => themeShadow(el));
}

// Games are played in our own player window, so Lumin's built-in player is
// blocked here: a capture-phase listener resolves the clicked card before the
// SDK sees the event and swallows it.
function interceptCardClick(el: HTMLElement) {
  el.addEventListener(
    'click',
    (event) => {
      const path = event.composedPath();
      let card: HTMLElement | null = null;
      for (const node of path) {
        if (node instanceof HTMLElement && node.classList.contains('lumin-card')) {
          card = node;
          break;
        }
      }
      if (!card) return;

      const img = card.querySelector<HTMLImageElement>('img[data-game-id]');
      const id = img?.getAttribute('data-game-id');
      if (!id) return;

      event.preventDefault();
      event.stopPropagation();

      const name =
        (card.getAttribute('aria-label') || '').replace(/^Play\s+/, '') ||
        img?.alt ||
        card.textContent?.trim() ||
        'Game';
      void openGame({ id, name, image: img?.currentSrc || img?.src || '' });
    },
    true,
  );
}

function armWatchdog() {
  window.clearTimeout(loadWatchdog);
  loadWatchdog = window.setTimeout(() => {
    playLoading.value = false;
  }, 12000);
}

function onFrameLoad() {
  window.clearTimeout(loadWatchdog);
  playLoading.value = false;
}

async function openGame(game: Game) {
  window.clearTimeout(loadWatchdog);
  playError.value = false;
  playUrl.value = '';
  playLoading.value = true;
  playing.value = game;
  iframeKey.value++;
  armWatchdog();
  try {
    if (!luminReady) throw new Error('lumin not started');
    await luminReady;
    const lumin = win.Lumin;
    if (!lumin) throw new Error('no Lumin');
    const { url } = await lumin.getGameUrl(game.id);
    if (playing.value?.id === game.id) {
      playUrl.value = url;
    }
  } catch (err) {
    console.error('openGame:', err);
    if (playing.value?.id === game.id) {
      playLoading.value = false;
      playError.value = true;
    }
  }
}

function reloadGame() {
  if (!playing.value) return;
  void openGame(playing.value);
}

async function enterFullscreen() {
  const frame = windowEl.value;
  if (!frame) return;
  try {
    await frame.requestFullscreen();
  } catch {}
}

function closeGame() {
  window.clearTimeout(loadWatchdog);
  try {
    win.Lumin?.endGame();
  } catch {}
  playing.value = null;
  playUrl.value = '';
  playLoading.value = false;
  playError.value = false;
}

onMounted(() => {
  if (!luminEl) {
    luminEl = document.createElement('div');
    luminEl.className = 'sg-lumin-host';
    interceptCardClick(luminEl);
  }
  slot.value?.appendChild(luminEl);
  if (!luminReady) {
    const el = luminEl;
    luminReady = startLumin(el).catch((err) => {
      console.error(err);
      luminEl = null;
      luminReady = null;
      error.value = "Games couldn't load right now. Try refreshing.";
    });
  }
});

onUnmounted(() => {
  window.clearTimeout(loadWatchdog);
  try {
    win.Lumin?.endGame();
  } catch {}
  luminEl?.remove();
});
</script>

<template>
  <div class="gamesPage">
    <p v-if="error" class="gamesError">{{ error }}</p>

    <div v-show="!playing" ref="slot" class="gamesSlot"></div>

    <div v-if="playing" class="playerStage" role="dialog" aria-label="Game player">
      <div ref="windowEl" class="playerWindow">
        <div v-if="playLoading" class="loadBar" aria-hidden="true"></div>

        <iframe
          v-if="playUrl"
          :key="iframeKey"
          class="playerFrame"
          :src="playUrl"
          :title="playing.name"
          allow="autoplay; fullscreen; pointer-lock; gamepad"
          referrerpolicy="strict-origin-when-cross-origin"
          allowfullscreen
          @load="onFrameLoad"
        ></iframe>

        <div v-else-if="playError" class="playerMessage">
          <Gamepad2 aria-hidden="true" />
          <p>Game couldn't load right now.</p>
          <button class="retryBtn" type="button" @click="reloadGame">Retry</button>
        </div>

        <div v-else class="playerPlaceholder" aria-hidden="true">
          <Gamepad2 />
        </div>

        <div class="playerTab">
          <div class="playerInfo">
            <button
              class="playerAction"
              type="button"
              aria-label="Back to games"
              title="Back"
              @click="closeGame"
            >
              <ArrowLeft aria-hidden="true" />
            </button>
            <img
              v-if="playing.image"
              class="playerIcon"
              :src="playing.image"
              alt=""
            />
            <span v-else class="playerIcon placeholder" aria-hidden="true">
              <Gamepad2 />
            </span>
            <span class="playerName">{{ playing.name }}</span>
          </div>

          <div class="playerActions">
            <button
              class="playerAction"
              type="button"
              aria-label="Fullscreen"
              title="Fullscreen"
              @click="enterFullscreen"
            >
              <Maximize aria-hidden="true" />
            </button>
            <button
              class="playerAction"
              type="button"
              aria-label="Reload game"
              title="Reload"
              @click="reloadGame"
            >
              <RefreshCw aria-hidden="true" :class="{ spinning: playLoading }" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gamesPage {
  position: relative;
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  box-sizing: border-box;
  padding: 20px clamp(12px, 3vw, 32px) 32px;
  animation: fadeIn 200ms ease-out both;
}

.gamesPage::-webkit-scrollbar {
  display: none;
}

.gamesSlot {
  width: 100%;
  max-width: 1400px;
  margin: 0 auto;
}

.gamesError {
  color: var(--sg-text-muted);
  text-align: center;
}

.playerStage {
  position: absolute;
  inset: 0;
  z-index: 1;
  box-sizing: border-box;
  padding: 5rem;
  overflow: hidden;
  background: transparent;
}

.playerWindow {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  overflow: hidden;
  border: 2px solid var(--sg-border);
  border-radius: 12px;
  background: var(--sg-surface);
}

.playerFrame {
  display: block;
  flex: 1;
  min-width: 0;
  min-height: 0;
  width: 100%;
  border: 0;
  background: #000;
}

.playerPlaceholder {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  background: var(--sg-surface-raised);
  color: var(--sg-text-muted);
}

.playerPlaceholder svg {
  width: 42px;
  height: 42px;
}

.playerMessage {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: var(--sg-surface-raised);
  color: var(--sg-text-muted);
  text-align: center;
}

.playerMessage svg {
  width: 38px;
  height: 38px;
}

.playerMessage p {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.playerTab {
  display: flex;
  flex: 0 0 48px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  box-sizing: border-box;
  padding: 0 8px 0 12px;
  border-top: 2px solid var(--sg-border);
  background: var(--sg-surface);
  color: var(--sg-text);
}

.playerInfo {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 10px;
}

.playerIcon {
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  border-radius: 6px;
  object-fit: cover;
}

.playerIcon.placeholder {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--sg-surface-raised);
  color: var(--sg-text-muted);
}

.playerIcon.placeholder svg {
  width: 14px;
  height: 14px;
}

.playerName {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.playerActions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
}

.playerAction {
  display: inline-flex;
  width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--sg-text-soft);
  cursor: pointer;
}

.playerAction:hover {
  background: var(--sg-surface-hover);
  color: var(--sg-text);
}

.playerAction:focus-visible {
  outline: 2px solid var(--sg-accent-light);
  outline-offset: 2px;
}

.playerAction svg {
  width: 18px;
  height: 18px;
}

.loadBar {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 2;
  width: 100%;
  height: 3px;
  overflow: hidden;
  border-radius: 999px;
}

.loadBar::after {
  content: '';
  position: absolute;
  top: 0;
  left: -40%;
  width: 40%;
  height: 100%;
  border-radius: 999px;
  background: var(--sg-accent);
  animation: slide 1s ease-in-out infinite;
}

.spinning {
  animation: spin 0.9s linear infinite;
}

.retryBtn {
  padding: 7px 18px;
  border: 0;
  border-radius: 9px;
  background: var(--sg-accent);
  color: var(--sg-text);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes slide {
  to {
    left: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .gamesPage {
    animation: none;
  }

  .spinning,
  .loadBar::after {
    animation: none;
  }

  .loadBar::after {
    left: 0;
    width: 100%;
    opacity: 0.6;
  }
}

@media (max-width: 768px) {
  .playerStage {
    padding: 10px;
  }
}
</style>

<style>
.sg-lumin-host {
  --lumin-bg: transparent !important;
  --lumin-surface: var(--sg-surface) !important;
  --lumin-surface-hover: var(--sg-surface-hover) !important;
  --lumin-border: var(--sg-border) !important;
  --lumin-text: var(--sg-text) !important;
  --lumin-text-secondary: var(--sg-text-muted) !important;
  --lumin-accent: var(--sg-accent) !important;
  --lumin-accent-hover: color-mix(in srgb, var(--sg-accent) 80%, white) !important;
  --lumin-input-bg: var(--sg-surface-raised) !important;
  --lumin-input-border: var(--sg-border) !important;
  --lumin-card-shadow: 0 6px 16px var(--sg-shadow-soft) !important;
  --lumin-skeleton: var(--sg-surface-raised) !important;
  --lumin-skeleton-shine: var(--sg-surface-hover) !important;
  max-width: 1400px;
  margin: 0 auto;
}

.lumin-player {
  background: var(--sg-page-bg) !important;
}

.lumin-player-flyout {
  background: color-mix(in srgb, var(--sg-surface) 88%, transparent) !important;
  border: 2px solid var(--sg-border) !important;
  box-shadow: 0 6px 24px var(--sg-shadow-strong) !important;
}

.lumin-player-flyout-label {
  color: var(--sg-text-soft) !important;
  font-family: inherit !important;
}

.lumin-player-close {
  background: var(--sg-accent) !important;
  color: var(--sg-text) !important;
}

.lumin-player-close:hover {
  background: var(--sg-accent-soft) !important;
}
</style>
