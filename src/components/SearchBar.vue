<script setup lang="ts">
import { Search as SearchIcon } from '@lucide/vue';

const props = defineProps<{
  id: string;
  label: string;
  placeholder: string;
}>();

const model = defineModel<string>({ required: true });
const emit = defineEmits<{ submit: [] }>();
</script>

<template>
  <form class="searchWrap" role="search" @submit.prevent="emit('submit')">
    <SearchIcon class="searchIcon" aria-hidden="true" />
    <label class="visuallyHidden" :for="props.id">{{ props.label }}</label>
    <input
      :id="props.id"
      v-model="model"
      type="search"
      :placeholder="props.placeholder"
      autocomplete="off"
    />
  </form>
</template>

<style scoped>
.searchWrap {
  display: flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  width: 100%;
  height: 48px;
  padding: 0 16px;
  border: 2px solid var(--sg-border);
  border-radius: 14px;
  background: var(--sg-surface);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.22);
  transition: border-color 0.15s, box-shadow 0.15s;
}

.searchWrap:focus-within {
  border-color: var(--sg-border);
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--sg-border) 28%, transparent),
    0 6px 16px rgba(0, 0, 0, 0.22);
}

.searchIcon {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  color: var(--sg-text-muted);
}

.searchWrap input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--sg-text);
  font-family: inherit;
  font-size: 15px;
}

.searchWrap input:focus {
  outline: none;
}

.searchWrap input::placeholder {
  color: var(--sg-text-muted);
}

.visuallyHidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
