<script setup lang="ts">
// [파일 설명] 로그아웃 버튼. 서버 세션을 끝낸 뒤 done을 알리고, 이 기기 정리와 화면 이동은 부모(헤더)가 맡습니다.
import { ref } from 'vue'
import { logout } from '@shared/api'
import { HudButton } from '@shared/ui'

// beforeLogout: 세션이 남아 있을 때 정리할 일(예: 이 브라우저의 알림 구독 해지). 로그아웃 뒤에는 서버가 누군지 몰라 못 지웁니다.
const props = defineProps<{ beforeLogout?: () => Promise<void> }>()
// defineEmits: 부모에게 보낼 이벤트와 인자 타입. done은 인자가 없습니다.
const emit = defineEmits<{ done: [] }>()
const pending = ref(false)
const error = ref('')

async function run() {
  // 이미 보내는 중이면 다시 보내지 않습니다.
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    // 정리가 실패해도 로그아웃은 계속합니다.
    await props.beforeLogout?.().catch(() => {})
    await logout()
    emit('done')
  } catch {
    error.value = '로그아웃하지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <span class="logout">
    <HudButton size="sm" :disabled="pending" @click="run">로그아웃</HudButton>
    <!-- role="alert": 글자가 생기면 화면 낭독기가 바로 읽습니다. 처음부터 두고 내용만 바꿔야 고르게 읽힙니다. -->
    <span role="alert" class="logout__error">{{ error }}</span>
  </span>
</template>

<style scoped>
.logout {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.logout__error {
  font-size: 0.75rem;
  color: var(--color-critical);
}
</style>
