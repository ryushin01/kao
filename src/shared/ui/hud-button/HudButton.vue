<script setup lang="ts">
// [파일 설명] KAO의 기본 버튼(HUD: 계기판처럼 겹쳐 보이는 화면 장식 이름). 네이티브 <button>을 그대로 써서 키보드·화면 낭독기 동작을 브라우저에 맡깁니다.
// Vue 3.5의 props 구조 분해: defineProps의 결과를 바로 구조 분해하고 = 뒤에 기본값을 적습니다(withDefaults가 필요 없음).
// 구조 분해한 이름도 반응형으로 남습니다(컴파일러가 props.variant 읽기로 바꿔 줌).
const {
  // 모양: primary(진홍 채움) 또는 ghost(테두리만)
  variant = 'ghost',
  // 크기: md(높이 44px) 또는 sm(36px)
  size = 'md',
  // form 안에서 실수로 제출하지 않도록 기본은 button입니다(<button>의 HTML 기본값은 submit).
  type = 'button',
  disabled = false,
  // 켜고 끄는 버튼이면 true/false, 아니면 undefined. undefined면 aria-pressed 속성 자체를 붙이지 않아 보통 버튼으로 읽힙니다.
  pressed = undefined,
} = defineProps<{
  variant?: 'primary' | 'ghost'
  size?: 'md' | 'sm'
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  pressed?: boolean | undefined
}>()
</script>

<template>
  <!-- aria-pressed: 화면 낭독기가 '눌림/안 눌림'을 읽는 토글 버튼 표시 -->
  <button :type="type" :class="['hud-button', `hud-button--${variant}`, `hud-button--${size}`]" :disabled="disabled" :aria-pressed="pressed">
    <!-- <slot />: 부모가 <HudButton>…</HudButton> 사이에 넣은 내용이 이 자리에 들어갑니다. -->
    <slot />
  </button>
</template>

<style scoped>
/* scoped: 이 스타일은 이 컴포넌트의 요소에만 적용됩니다(Vue가 고유 속성을 붙여 범위를 좁힘). */
.hud-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);

  /* 누르는 영역 44px(2.75rem) 이상: WCAG 2.2 조작 크기 권장값 */
  min-height: 2.75rem;
  padding: 0 var(--space-4);
  border: 1px solid var(--color-line-strong);
  border-radius: 0;
  background: transparent;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  letter-spacing: 0.02em;
  cursor: pointer;

  /* 색이 바뀔 때 부드럽게. var(--ease-out)은 tokens.css의 공용 곡선입니다. */
  transition:
    background-color 0.2s var(--ease-out),
    border-color 0.2s var(--ease-out);
}

.hud-button--sm {
  /* 작은 버튼도 36px로 WCAG 2.2 최소(24px)보다 큽니다. */
  min-height: 2.25rem;
  padding: 0 var(--space-3);
  font-size: 0.75rem;
}

.hud-button--primary {
  background: var(--color-crimson);
  border-color: var(--color-crimson);
  color: #fff;
}

/* :not(:disabled): 꺼진 버튼은 마우스를 올려도 바뀌지 않게 */
.hud-button--primary:hover:not(:disabled) {
  background: #a30d0d;
  border-color: var(--color-crimson-text);
}

/* 켜진 토글(aria-pressed="true")은 마우스를 올린 모양과 같게 보여 상태를 색·테두리로 함께 알립니다. */
.hud-button--ghost:hover:not(:disabled),
.hud-button[aria-pressed='true'] {
  border-color: var(--color-crimson-text);
  background: var(--color-crimson-deep);
}

.hud-button:disabled {
  /* 꺼진 버튼: 누를 수 없음을 커서와 흐린 정도로 알립니다. */
  cursor: not-allowed;
  opacity: 0.55;
}
</style>
