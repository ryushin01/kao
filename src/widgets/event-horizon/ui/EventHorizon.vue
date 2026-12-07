<script setup lang="ts">
// [파일 설명] 스크롤할수록 블랙홀(사건의 지평선)에 다가가는 배경입니다. 꾸밈용이라 보조기기에서는 숨깁니다(aria-hidden).
// 셰이더 하나만 그리므로 three.js 없이 WebGL을 직접 씁니다(소개 화면 첫 로딩에서 three.js를 받지 않음).
// WebGL context를 만드는 일은 GPU 없는 기기에서 CPU로 초기화해 주 스레드를 오래 막으므로(CI의 Lighthouse에서 1초 넘는
// 긴 task), 첫 화면 뒤 화면을 쓰기 시작하거나 15초가 지나 한가할 때 시작하고 그 전에는 CSS로 그린 배경을 보입니다.
// context를 따로 만들어 확인하지 않고(isWebGLAvailable) 셰이더용 context를 바로 만들어, 실패하면 CSS 배경으로 둡니다.
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useMotion, whenIdleAfterFirstUse } from '@shared/lib'
import { createShaderCanvas } from '../lib/shader-canvas'
import type { ShaderCanvas } from '../lib/shader-canvas'
import { fragmentShader } from '../lib/shaders'

// 템플릿의 <canvas ref="canvas">
const canvas = useTemplateRef('canvas')
// WebGL로 그릴 수 있는지(실패하면 캔버스를 지우고 CSS 배경만)
const supported = ref(true)
// 셰이더가 그리기 시작했는지(그 전까지 CSS 배경을 덮어 둠)
const started = ref(false)
// '첫 사용 뒤 한가할 때' 예약을 취소하는 함수
let cancelStart = () => {}
const { paused } = useMotion()
// 셰이더 무대(반응형일 필요가 없어 보통 변수)
let stage: ShaderCanvas | null = null
// 스크롤 진행률: target은 지금 스크롤 위치(0~1), current는 화면에 그린 값(부드럽게 따라감)
let target = 0
let current = 0
// scroll 리스너를 뗄 때 쓸 컨트롤러
const listeners = new AbortController()

// 스크롤 위치를 0~1로 읽습니다.
const readScroll = () => {
  const max = document.documentElement.scrollHeight - window.innerHeight
  target = max > 0 ? Math.min(1, window.scrollY / max) : 0
  // 움직임을 멈춘 상태면 부드럽게 따라가지 않고 바로 맞춰 한 번만 그립니다.
  if (paused.value) {
    current = target
    stage?.invalidate()
  }
}

function start() {
  if (!canvas.value) {
    supported.value = false
    return
  }
  // 셰이더 시간(초). 12초에서 시작해야 첫 화면이 원반이 고르게 퍼진 모습입니다.
  let time = 12
  stage = createShaderCanvas({
    canvas: canvas.value,
    fragmentShader,
    // 전체 화면 셰이더라 픽셀 수가 곧 부하입니다. 흐린 배경이므로 1배 해상도로 충분합니다.
    maxPixelRatio: 1,
    onFrame(delta) {
      if (!paused.value) {
        time += delta
        // 지수 감쇠로 목표값을 따라갑니다(초당 약 3배 속도로 가까워짐).
        current += (target - current) * Math.min(1, delta * 3)
      }
      // uniform: 셰이더에 바깥에서 넣는 값(프레임마다 같은 값을 모든 픽셀이 씀)
      stage?.setUniform('uTime', time)
      stage?.setUniform('uProgress', current)
    },
    // 컨텍스트를 되찾은 뒤 셰이더를 다시 만들지 못하면 CSS 배경으로 돌아갑니다.
    onFailure() {
      stage?.dispose()
      stage = null
      supported.value = false
    },
  })
  if (!stage) {
    supported.value = false
    return
  }
  started.value = true
  stage.setPlaying(!paused.value)
  readScroll()
  // passive: 스크롤을 막지 않겠다는 약속이라 브라우저가 스크롤을 지연 없이 처리합니다.
  window.addEventListener('scroll', readScroll, { passive: true, signal: listeners.signal })
}

onMounted(() => {
  cancelStart = whenIdleAfterFirstUse(start)
})

// 움직임을 멈추면 그리기 반복도 멈춥니다(멈춘 모습은 한 번 그림).
watch(paused, (value) => stage?.setPlaying(!value))

onBeforeUnmount(() => {
  cancelStart()
  listeners.abort()
  stage?.dispose()
  stage = null
})
</script>

<template>
  <div class="event-horizon" aria-hidden="true">
    <canvas v-if="supported" ref="canvas" class="event-horizon__canvas" />
    <!-- 셰이더를 시작하기 전과 WebGL을 쓸 수 없을 때 보이는 CSS 그림(같은 블랙홀을 그라데이션으로 흉내 냄) -->
    <div v-if="!started" class="event-horizon__fallback" />
  </div>
</template>

<style scoped>
.event-horizon {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background: var(--color-void);
}

.event-horizon__canvas {
  width: 100%;
  height: 100%;
}

.event-horizon__fallback {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 50% 50%, #000 0 9vmin, transparent 9.5vmin),
    radial-gradient(ellipse 34vmin 8vmin at 50% 52%, rgb(255 120 80 / 70%), rgb(139 0 0 / 50%) 45%, transparent 70%),
    radial-gradient(circle at 50% 50%, rgb(139 0 0 / 45%), transparent 45vmin), #000;
}
</style>
