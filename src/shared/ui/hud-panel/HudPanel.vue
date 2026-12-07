<script setup lang="ts">
// [파일 설명] 관제 화면의 패널 상자. 모서리 장식 두 개와 진홍빛 그라데이션 배경을 그립니다.
// as: 어떤 태그로 그릴지(기본 section). labelledby: 패널 제목 요소의 id. 둘 다 접근성 이름을 주어 화면 낭독기의 '영역 목록'에 이름이 보이게 합니다.
const { as = 'section', labelledby = undefined } = defineProps<{ as?: string; labelledby?: string }>()
</script>

<template>
  <!-- <component :is>: as에 적은 태그(section, article 등)로 바꿔 그리는 Vue의 동적 컴포넌트입니다. -->
  <component :is="as" class="hud-panel" :aria-labelledby="labelledby">
    <!-- 모서리 장식은 꾸밈이라 화면 낭독기에서 숨깁니다. -->
    <span class="hud-panel__corner hud-panel__corner--tl" aria-hidden="true" />
    <span class="hud-panel__corner hud-panel__corner--br" aria-hidden="true" />
    <slot />
  </component>
</template>

<style scoped>
.hud-panel {
  position: relative;

  /* min-width: 0: 격자(grid)·flex 안에서 내용이 넓어도 패널이 부모 밖으로 밀려나지 않게 합니다. */
  min-width: 0;
  padding: var(--space-6);
  border: 1px solid var(--color-line);

  /* 위쪽만 살짝 붉게 물드는 HUD 배경(위 8% 진홍 → 40%에서 투명) */
  background: linear-gradient(180deg, rgb(139 0 0 / 8%), transparent 40%), var(--color-surface);
}

.hud-panel__corner {
  /* 모서리 장식: 테두리 두 변만 굵게 그린 작은 사각형 */
  position: absolute;
  width: 0.75rem;
  height: 0.75rem;
  border-color: var(--color-crimson-text);
  border-style: solid;
  pointer-events: none;
}

.hud-panel__corner--tl {
  /* -1px: 패널 테두리 바로 위에 겹치게 */
  top: -1px;
  left: -1px;
  border-width: 2px 0 0 2px;
}

.hud-panel__corner--br {
  right: -1px;
  bottom: -1px;
  border-width: 0 2px 2px 0;
}
</style>
