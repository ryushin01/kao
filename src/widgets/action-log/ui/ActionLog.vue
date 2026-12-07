<script setup lang="ts">
// [파일 설명] 원격 조치 기록 패널: 보낸 명령과 차량의 결과(전송·완료·실패)를 최근 것부터 limit개 보여 줍니다.
import { computed, useId } from 'vue'
import { ACTIONS } from '@shared/api'
import type { ActionLogEntry } from '@shared/api'
import { formatClock, toIsoString } from '@shared/lib'
import { HudPanel } from '@shared/ui'

const { entries, limit = 8, title = '원격 조치 기록' } = defineProps<{ entries: ActionLogEntry[]; limit?: number; title?: string }>()
// 단계의 한국어 이름. ActionLogEntry['phase']는 그 타입의 phase 속성 타입('sent' | 'completed' | 'failed')입니다.
const PHASE_LABELS: Record<ActionLogEntry['phase'], string> = { sent: '전송', completed: '완료', failed: '실패' }

const id = useId()
// 최근 limit개만(목록이 길어지지 않게)
const visible = computed(() => entries.slice(0, limit))
</script>

<template>
  <HudPanel class="action-log" :labelledby="`${id}-title`">
    <h2 :id="`${id}-title`" class="action-log__title">{{ title }}</h2>
    <!-- ol(순서 있는 목록): 시간 순서가 의미 있는 기록이라 -->
    <ol v-if="visible.length" class="action-log__list">
      <!-- data-phase로 단계별 색을 고릅니다. -->
      <li v-for="entry in visible" :key="entry.id" :data-phase="entry.phase">
        <time :datetime="toIsoString(entry.at)" class="tabular hud-label">{{ formatClock(entry.at) }}</time>
        <span class="action-log__phase">{{ PHASE_LABELS[entry.phase] }}</span>
        <span class="action-log__message">{{ entry.message }}</span>
        <!-- 화면에는 문장만 보이고, 화면 낭독기에는 조치 이름도 덧붙여 읽어 줍니다. -->
        <span class="visually-hidden">({{ ACTIONS[entry.action].label }})</span>
      </li>
    </ol>
    <p v-else class="action-log__empty">아직 보낸 원격 조치가 없습니다.</p>
  </HudPanel>
</template>

<style scoped>
.action-log {
  display: grid;
  gap: var(--space-4);
  align-content: start;
}

.action-log__title {
  font-size: 1.25rem;
}

.action-log__list {
  display: grid;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.action-log__list li {
  display: grid;
  grid-template-columns: auto auto 1fr;
  align-items: baseline;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--color-line);
  font-size: 0.875rem;
}

.action-log__phase {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  color: var(--color-warning);
}

[data-phase='completed'] .action-log__phase {
  color: var(--color-nominal);
}

[data-phase='failed'] .action-log__phase {
  color: var(--color-critical);
}

.action-log__empty {
  color: var(--color-text-muted);
}
</style>
