<script setup lang="ts">
// [파일 설명] 로딩 화면 겉모습: 화면을 덮는 반투명 막 위에 Rive 계기판(준비되면) 또는 가는 진행 막대(대신)를 그립니다.
// 상태는 role="status" 글자('화면을 불러오는 중')로 알리고 초점은 옮기지 않습니다.
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { readyDrivingUi } from '../lib/preload'
import type { DrivingUiAssets } from '../lib/preload'
import type { DrivingUiPlayer } from '../lib/rive-player'
import type { RouteLoadingPhase } from '../model/route-loading'

const {
  phase,
  progress,
  still = false,
  // 기본값은 미리 받아 둔 Rive 자산을 꺼내는 함수(테스트에서는 가짜로 바꿈)
  getAssets = readyDrivingUi,
} = defineProps<{
  phase: RouteLoadingPhase
  progress: number
  /** 동작 줄이기: 멈춘 한 장면만 보여 줍니다. */
  still?: boolean
  /** 미리 받아 둔 Rive 런타임과 파일. 아직이면 null이고 CSS 로딩 표시로 대신합니다. */
  getAssets?: () => DrivingUiAssets | null
}>()

// 보이는 단계(로딩 중이거나 마무리 중)
const visible = computed(() => phase === 'loading' || phase === 'finishing')
const canvas = useTemplateRef('canvas')
// Rive가 첫 장면을 그렸는지(그 전에는 CSS 막대가 보임)
const riveReady = ref(false)
// 지금 그리는 Rive 플레이어
let player: DrivingUiPlayer | undefined

// 플레이어를 정리하고 CSS 표시로 돌아갑니다.
function stopPlayer() {
  player?.destroy()
  player = undefined
  riveReady.value = false
}

// 보이기 시작하면 플레이어를 만듭니다.
async function startPlayer() {
  const assets = getAssets()
  if (!assets) return
  // 캔버스가 DOM에 그려진 뒤(nextTick)에 만듭니다.
  await nextTick()
  // 기다리는 사이 사라졌거나 이미 만들었으면 그만둡니다.
  if (!canvas.value || !visible.value || player) return
  try {
    player = assets.createPlayer(canvas.value, {
      still,
      onReady: () => {
        // 그사이 정리됐으면(player가 비면) 준비 표시를 켜지 않습니다.
        if (player) riveReady.value = true
      },
    })
    // 지금 진행률과 단계부터 맞춥니다.
    player.setProgress(progress)
    if (phase === 'finishing') player.finish()
  } catch {
    // 그리지 못하면(WebGL·캔버스 문제 등) CSS 로딩 표시로 둡니다.
    stopPlayer()
  }
}

// 보이면 만들고 숨으면 정리합니다. immediate: 처음부터 보이는 경우도 처리
watch(visible, (shown) => (shown ? void startPlayer() : stopPlayer()), { immediate: true })
// 진행률·단계가 바뀌면 계기판에 넣습니다. 구조 분해한 prop은 () => progress처럼 함수로 감싸 지켜봅니다.
watch(
  () => progress,
  (next) => player?.setProgress(next),
)
watch(
  () => phase,
  (next) => {
    if (next === 'finishing') player?.finish()
  },
)
onBeforeUnmount(stopPlayer)
</script>

<template>
  <div class="route-loader" :class="{ 'route-loader--still': still, 'route-loader--finishing': phase === 'finishing' }">
    <div v-if="visible" class="route-loader__backdrop">
      <div class="route-loader__stage">
        <!--
          계기판은 장식입니다. 상태는 아래 role="status" 글자로 알립니다.
          그리기 전에도 크기를 재야 하므로 숨기지 않고 투명하게 둡니다.
        -->
        <canvas ref="canvas" class="route-loader__canvas" :class="{ 'route-loader__canvas--ready': riveReady }" aria-hidden="true" />
        <div v-if="!riveReady" class="route-loader__fallback" aria-hidden="true">
          <!-- 진행 막대: 너비 대신 transform(scaleX)으로 늘려 레이아웃을 다시 계산하지 않습니다(GPU 합성만). -->
          <span class="route-loader__bar" :style="{ transform: `scaleX(${Math.max(0.04, progress)})` }" />
        </div>
      </div>
    </div>
    <!-- 알림 영역은 늘 두고 글자만 바꿉니다(처음부터 있어야 화면 낭독기가 바뀐 내용을 읽음). 초점은 옮기지 않습니다. -->
    <p class="route-loader__status" role="status">{{ visible ? '화면을 불러오는 중' : '' }}</p>
  </div>
</template>

<style scoped>
.route-loader__backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  background: rgb(0 0 0 / 86%);

  /* 보기만 하는 화면입니다. 누르기와 초점은 그 아래 화면에 그대로 둡니다(pointer-events: none). */
  pointer-events: none;
  animation: route-loader-in 160ms var(--ease-out) both;
  transition: opacity 240ms var(--ease-out) 160ms;
}

.route-loader--finishing .route-loader__backdrop {
  opacity: 0;
}

.route-loader__stage {
  display: grid;
  place-items: center;
  width: min(88vw, 34rem);
  aspect-ratio: 1;
}

.route-loader__stage > * {
  grid-area: 1 / 1;
}

.route-loader__canvas {
  width: 100%;
  height: 100%;
  opacity: 0;

  /* 아트보드 바탕(네모)이 보이지 않게 가장자리를 흐립니다. */
  mask-image: radial-gradient(closest-side, #000 72%, transparent);
}

.route-loader__canvas--ready {
  opacity: 1;
}

.route-loader__fallback {
  width: min(60vw, 16rem);
  height: 2px;
  overflow: hidden;
  background: var(--color-line);
}

.route-loader__bar {
  display: block;
  width: 100%;
  height: 100%;
  background: #8b0000;
  transform-origin: left center;
  transition: transform 200ms linear;
  animation: route-loader-pulse 1.2s ease-in-out infinite alternate;
}

.route-loader__status {
  position: fixed;
  left: 50%;
  bottom: max(var(--space-12), 12vh);
  z-index: 51;
  margin: 0;
  color: var(--color-text);
  font-size: 0.875rem;
  letter-spacing: 0.08em;
  transform: translateX(-50%);
  pointer-events: none;
}

.route-loader--still .route-loader__backdrop,
.route-loader--still .route-loader__bar {
  animation: none;
  transition: none;
}

/* 동작 줄이기: 나타나기·깜박임 애니메이션을 끕니다. */
@media (prefers-reduced-motion: reduce) {
  .route-loader__backdrop,
  .route-loader__bar {
    animation: none;
    transition: none;
  }
}

@keyframes route-loader-in {
  from {
    opacity: 0;
  }
}

@keyframes route-loader-pulse {
  to {
    opacity: 0.45;
  }
}
</style>
