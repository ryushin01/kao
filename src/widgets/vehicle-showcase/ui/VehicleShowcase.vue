<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue'
import type { VehicleSnapshot } from '@shared/api'
import { useLazyScene, useMotion } from '@shared/lib'
import { HudButton } from '@shared/ui'
import { MODEL_PROFILES } from '@entities/vehicle'

const { vehicle, controls = true } = defineProps<{
  vehicle: Pick<VehicleSnapshot, 'modelId' | 'paint' | 'speed' | 'metrics' | 'maker'>
  controls?: boolean
}>()

const canvas = useTemplateRef('canvas')
const { paused } = useMotion()
const { scene, stale, drawable } = useLazyScene(
  canvas,
  () => import('../lib/showcase-scene'),
  ({ createShowcaseScene }, element) => createShowcaseScene({ canvas: element, vehicle, playing: !paused.value }),
)

const profile = computed(() => MODEL_PROFILES[vehicle.modelId])
const label = computed(() => `${profile.value.displayName} 미니어처, ${vehicle.paint.name} 색상. 턴테이블 위 3D 모델`)

const reload = () => window.location.reload()

watch(
  () => vehicle,
  (next) => scene.value?.setVehicle(next),
)
watch(paused, (value) => scene.value?.setPlaying(!value))
</script>

<template>
  <div class="showcase">
    <div class="showcase__stage">
      <canvas v-if="drawable" ref="canvas" class="showcase__canvas" role="img" :aria-label="label" />
      <p v-else-if="stale" class="showcase__fallback">
        새 버전이 배포되어 3D 미니어처를 불러오지 못했습니다. 새로 고치면 다시 보입니다.
        <HudButton size="sm" class="showcase__reload" @click="reload">새로 고침</HudButton>
      </p>
      <p v-else class="showcase__fallback">이 브라우저에서는 3D 미니어처를 그릴 수 없습니다(WebGL 미지원).</p>
    </div>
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
