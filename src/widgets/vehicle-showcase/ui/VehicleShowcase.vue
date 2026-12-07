<script setup lang="ts">
// [파일 설명] 턴테이블 미니어처 위젯: 탈것 한 대를 3D로 돌려 봅니다(소개 화면의 미니어처 장, 탈것 상세).
// 3D 장면 코드(three.js 포함)는 캔버스가 화면 가까이 올 때 받습니다(useLazyScene). 그 전·실패하면 글자 안내를 보입니다.
import { computed, useTemplateRef, watch } from 'vue'
import type { VehicleSnapshot } from '@shared/api'
import { useLazyScene, useMotion } from '@shared/lib'
import { HudButton } from '@shared/ui'
import { MODEL_PROFILES } from '@entities/vehicle'

const { vehicle, controls = true } = defineProps<{
  // Pick으로 필요한 값만 받아, 소개 화면의 요약 데이터(위치 없음)로도 그릴 수 있습니다.
  vehicle: Pick<VehicleSnapshot, 'modelId' | 'paint' | 'speed' | 'metrics' | 'maker'>
  // 돌리기 버튼을 보일지(기본 보임)
  controls?: boolean
}>()

// 템플릿의 <canvas ref="canvas">
const canvas = useTemplateRef('canvas')
const { paused } = useMotion()
// 화면 가까이 오면 장면 코드를 받아(load) 장면을 만듭니다(build). scene으로 장면 메서드를 부르고, stale·drawable로 대체 안내를 고릅니다.
const { scene, stale, drawable } = useLazyScene(
  canvas,
  () => import('../lib/showcase-scene'),
  ({ createShowcaseScene }, element) => createShowcaseScene({ canvas: element, vehicle, playing: !paused.value }),
)

const profile = computed(() => MODEL_PROFILES[vehicle.modelId])
// 캔버스의 대체 글자(role="img"의 aria-label). 3D 그림을 볼 수 없는 사람에게 무엇이 있는지 알려 줍니다.
const label = computed(() => `${profile.value.displayName} 미니어처, ${vehicle.paint.name} 색상. 턴테이블 위 3D 모델`)

// 새 배포 뒤 옛 조각을 못 받을 때 새로 고침 버튼
const reload = () => window.location.reload()

// 탈것(도장·속도·분류)이 바뀌면 장면에 넣습니다. 구조 분해한 prop은 함수로 감싸 지켜봅니다.
watch(
  () => vehicle,
  (next) => scene.value?.setVehicle(next),
)
// 움직임을 멈추면 자동 회전도 멈춥니다.
watch(paused, (value) => scene.value?.setPlaying(!value))
</script>

<template>
  <div class="showcase">
    <div class="showcase__stage">
      <!-- role="img"와 aria-label로 캔버스를 그림 하나로 읽게 합니다. -->
      <canvas v-if="drawable" ref="canvas" class="showcase__canvas" role="img" :aria-label="label" />
      <p v-else-if="stale" class="showcase__fallback">
        새 버전이 배포되어 3D 미니어처를 불러오지 못했습니다. 새로 고치면 다시 보입니다.
        <HudButton size="sm" class="showcase__reload" @click="reload">새로 고침</HudButton>
      </p>
      <p v-else class="showcase__fallback">이 브라우저에서는 3D 미니어처를 그릴 수 없습니다(WebGL 미지원).</p>
    </div>
    <!-- 마우스로 끌지 않아도 키보드로 돌려 볼 수 있게 버튼을 둡니다(WCAG 2.1.1 키보드). -->
    <div v-if="controls && drawable" class="showcase__controls">
      <HudButton size="sm" @click="scene?.rotateBy(-Math.PI / 6)"> <span aria-hidden="true">←</span> 왼쪽으로 돌리기 </HudButton>
      <HudButton size="sm" @click="scene?.rotateBy(Math.PI / 6)"> 오른쪽으로 돌리기 <span aria-hidden="true">→</span> </HudButton>
      <HudButton size="sm" @click="scene?.reset()">처음 시점</HudButton>
    </div>
  </div>
</template>

<style scoped>
.showcase {
  display: grid;
  gap: var(--space-3);
}

.showcase__stage {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  background: radial-gradient(ellipse at 50% 70%, rgb(139 0 0 / 35%), transparent 60%), radial-gradient(ellipse at 50% 0%, #120808, #000 70%);
}

.showcase__canvas {
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: grab;
}

.showcase__canvas:active {
  cursor: grabbing;
}

.showcase__fallback {
  padding: var(--space-8);
  color: var(--color-text-muted);
}

.showcase__reload {
  display: flex;
  margin-top: var(--space-4);
}

.showcase__controls {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
