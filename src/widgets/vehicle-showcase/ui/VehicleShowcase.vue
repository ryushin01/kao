<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { VehicleSnapshot } from '@shared/api'
import { isWebGLAvailable, useMotion, whenNearViewport } from '@shared/lib'
import { HudButton } from '@shared/ui'
import { MODEL_PROFILES } from '@entities/vehicle'
import type { ShowcaseScene } from '../lib/showcase-scene'

const props = withDefaults(
  defineProps<{
    vehicle: Pick<VehicleSnapshot, 'modelId' | 'paint' | 'speed' | 'metrics' | 'maker'>
    controls?: boolean
  }>(),
  { controls: true },
)

const canvas = ref<HTMLCanvasElement | null>(null)
const supported = ref(true)
/** 3D 조각을 받지 못함(배포 뒤 열려 있던 화면은 이전 배포의 조각이 없어 못 받음) */
const stale = ref(false)
const drawable = computed(() => supported.value && !stale.value)
const scene = shallowRef<ShowcaseScene | null>(null)
const { paused } = useMotion()

const profile = computed(() => MODEL_PROFILES[props.vehicle.modelId])
const label = computed(
  () => `${profile.value.displayName} 미니어처, ${props.vehicle.paint.name} 색상. 턴테이블 위 3D 모델`,
)

let unmounted = false
let stopWatching = () => {}

// 화면 가까이 왔을 때 three.js와 3D 모델을 받아 장면을 만듭니다(소개 화면 아래쪽에 있을 때 첫 로딩을 가볍게).
async function start() {
  let createShowcaseScene: typeof import('../lib/showcase-scene').createShowcaseScene
  try {
    ;({ createShowcaseScene } = await import('../lib/showcase-scene'))
  } catch {
    // Vercel 무료 요금제는 이전 배포의 조각을 남기지 않아, 배포 전에 연 화면은 새로 고쳐야 미니어처를 받습니다.
    stale.value = true
    return
  }
  if (unmounted || !canvas.value) return
  scene.value = createShowcaseScene({ canvas: canvas.value, vehicle: props.vehicle, playing: !paused.value })
}

const reload = () => window.location.reload()

// WebGL을 쓸 수 있는지는 화면 가까이 왔을 때 확인합니다. 확인도 WebGL context를 만드는 일이라 GPU 없는 기기에서는
// 주 스레드를 오래 막아, 미니어처가 아래쪽에 있는 소개 화면의 첫 로딩에서 하지 않습니다.
onMounted(() => {
  if (!canvas.value) {
    supported.value = false
    return
  }
  stopWatching = whenNearViewport(canvas.value, () => {
    if (!isWebGLAvailable()) {
      supported.value = false
      return
    }
    void start()
  })
})

watch(
  () => props.vehicle,
  (vehicle) => scene.value?.setVehicle(vehicle),
)
watch(paused, (value) => scene.value?.setPlaying(!value))

onBeforeUnmount(() => {
  unmounted = true
  stopWatching()
  scene.value?.dispose()
  scene.value = null
})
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
      <HudButton size="sm" @click="scene?.rotateBy(-Math.PI / 6)">
        <span aria-hidden="true">←</span> 왼쪽으로 돌리기
      </HudButton>
      <HudButton size="sm" @click="scene?.rotateBy(Math.PI / 6)">
        오른쪽으로 돌리기 <span aria-hidden="true">→</span>
      </HudButton>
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
  background:
    radial-gradient(ellipse at 50% 70%, rgb(139 0 0 / 0.35), transparent 60%),
    radial-gradient(ellipse at 50% 0%, #120808, #000 70%);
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
