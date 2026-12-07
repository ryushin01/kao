<script setup lang="ts">
// [파일 설명] 애니메이션 정지 버튼(WCAG 2.2.2 움직임 멈춤). 블랙홀·3D 자동 회전·위치 보간을 한 번에 멈춥니다.
import { useMotion } from '@shared/lib'
import { HudButton } from '@shared/ui'

const { paused, toggle } = useMotion()
</script>

<template>
  <!-- 켜고 끄는 버튼이라 aria-pressed로 상태를 알립니다. ▶/❚❚ 기호는 장식이라 숨깁니다. -->
  <HudButton size="sm" :pressed="paused" @click="toggle">
    <span class="motion-toggle__icon" aria-hidden="true">{{ paused ? '▶' : '❚❚' }}</span>
    애니메이션 정지
  </HudButton>
</template>

<style scoped>
.motion-toggle__icon {
  font-size: 0.625rem;
}
</style>
