<script setup lang="ts">
// [파일 설명] 위험 알림(웹 푸시) 켜기·끄기·시험 버튼. 상태와 동작은 부모가 만든 usePush를 받아 씁니다.
import { computed } from 'vue'
import { HudButton } from '@shared/ui'
import type { usePush } from '../model/use-push'

// ReturnType<typeof usePush>: usePush가 돌려주는 객체의 타입을 그대로 씁니다.
const props = defineProps<{ push: ReturnType<typeof usePush> }>()
// ref들이라 구조 분해해도 반응성이 유지됩니다(ref 객체 자체를 꺼내므로).
const { state, busy, message, enable, disable, test } = props.push

// 서버에 설정이 없거나 지원하지 않는 브라우저면 헤더에 아무것도 그리지 않습니다.
// 알림이 차단된 경우에도 버튼만 두고, 눌렀을 때 허용하는 방법을 안내합니다(헤더에 문구를 늘 띄우지 않음).
const visible = computed(() => state.value === 'on' || state.value === 'off' || state.value === 'denied')
</script>

<template>
  <div v-if="visible" class="push">
    <!-- 켜진 상태는 aria-pressed와 ●/○ 모양으로 함께 알립니다. -->
    <HudButton v-if="visible" size="sm" :pressed="state === 'on'" :disabled="busy" @click="state === 'on' ? disable() : enable()">
      <span class="push__icon" aria-hidden="true">{{ state === 'on' ? '●' : '○' }}</span>
      위험 알림
    </HudButton>
    <HudButton v-if="state === 'on'" size="sm" :disabled="busy" @click="test">시험 알림</HudButton>
    <!-- 결과 안내(role="status") -->
    <p class="push__message" role="status">{{ message }}</p>
  </div>
</template>

<style scoped>
.push {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.push__icon {
  font-size: 0.625rem;
  color: var(--color-crimson-text);
}

.push__message {
  flex-basis: 100%;
  max-width: 22rem;
  font-size: 0.75rem;
  color: var(--color-text-muted);
}
</style>
