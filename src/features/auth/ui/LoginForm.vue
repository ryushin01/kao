<script setup lang="ts">
// [파일 설명] 로그인 폼과 데모 계정 바로 로그인 표입니다.
// 접근성: 입력칸마다 label을 for+id로 잇고, 빈 칸은 aria-invalid·aria-describedby로 오류 문장과 잇고, 첫 오류 칸으로 초점을 옮깁니다(WCAG 3.3.1).
// 브라우저의 기본 검사 말풍선 대신(novalidate) 같은 모양의 안내를 직접 보여 줍니다.
import { computed, nextTick, ref, useId, useTemplateRef } from 'vue'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, FLEET_SIZE } from '@shared/api'
import type { LoginRequest, SessionUser } from '@shared/api'
import { HudButton } from '@shared/ui'
import { useLogin } from '../model/use-login'

// send: 테스트·스토리용 가짜 요청. 운영에서는 비워 두어 실제 API를 씁니다.
const props = defineProps<{ send?: (body: LoginRequest) => Promise<{ user: SessionUser }> }>()
const emit = defineEmits<{ success: [user: SessionUser] }>()

// useId(): 서버·브라우저에서 같은 고유 id. 한 화면에 폼이 둘이어도 id가 겹치지 않습니다.
const id = useId()
// v-model로 입력칸과 이어지는 값
const login = ref('')
const password = ref('')
// useTemplateRef('이름'): 템플릿에서 ref="이름"을 단 요소를 가리킵니다(Vue 3.5). 초점을 옮길 때 씁니다.
const loginInput = useTemplateRef('loginInput')
const passwordInput = useTemplateRef('passwordInput')
// 칸마다 비었는지(제출할 때 채움)
const missing = ref<{ login: boolean; password: boolean }>({ login: false, password: false })
// 로그인 요청. 성공하면 부모에게 success로 알립니다(부모가 화면을 옮김).
const { mutate, isPending, error } = useLogin({ send: props.send, onSuccess: (user) => emit('success', user) })

// 칸 아래에 보일 오류 문장. 비어 있으면 그리지 않습니다.
const loginError = computed(() => (missing.value.login ? '아이디를 입력해 주세요. 데모 계정은 아래 표에 있습니다.' : ''))
const passwordError = computed(() => (missing.value.password ? '비밀번호를 입력해 주세요.' : ''))

// 제출: 빈 칸이 있으면 알리고 그 칸으로 초점을 옮기고, 없으면 보냅니다.
async function submit() {
  // 아이디는 앞뒤 공백을 빼고 봅니다(비밀번호는 공백도 글자일 수 있어 그대로).
  missing.value = { login: !login.value.trim(), password: !password.value }
  if (missing.value.login || missing.value.password) {
    // 오류 문장이 DOM에 그려진 뒤(nextTick) 초점을 옮겨야 화면 낭독기가 연결된 문장을 함께 읽습니다.
    await nextTick()
    // 첫 오류 칸으로 초점을 옮깁니다.
    const field = missing.value.login ? loginInput : passwordInput
    field.value?.focus()
    return
  }
  await mutate({ login: login.value.trim(), password: password.value })
}

// 데모 계정 버튼: 칸을 채우고 바로 보냅니다.
function useDemo(account: string) {
  login.value = account
  password.value = DEMO_PASSWORD
  missing.value = { login: false, password: false }
  void mutate({ login: account, password: DEMO_PASSWORD })
}
</script>

<template>
  <div class="login">
    <!-- @submit.prevent: 페이지를 새로 고치는 기본 제출을 막고 submit 함수를 부릅니다. -->
    <form class="login__form" novalidate :aria-describedby="`${id}-error`" @submit.prevent="submit">
      <div class="login__field">
        <!-- label의 for와 input의 id가 같으면 글자를 눌러도 칸에 초점이 가고, 화면 낭독기가 칸 이름으로 읽습니다. -->
        <label :for="`${id}-login`">아이디</label>
        <input
          :id="`${id}-login`"
          ref="loginInput"
          v-model="login"
          name="username"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          required
          :aria-invalid="missing.login ? 'true' : undefined"
          :aria-describedby="missing.login ? `${id}-login-error` : undefined"
          :aria-errormessage="missing.login ? `${id}-login-error` : undefined"
        />
        <p v-if="loginError" :id="`${id}-login-error`" class="login__field-error">{{ loginError }}</p>
      </div>
      <div class="login__field">
        <label :for="`${id}-password`">비밀번호</label>
        <input
          :id="`${id}-password`"
          ref="passwordInput"
          v-model="password"
          type="password"
          name="password"
          autocomplete="current-password"
          required
          :aria-invalid="missing.password ? 'true' : undefined"
          :aria-describedby="missing.password ? `${id}-password-error` : undefined"
          :aria-errormessage="missing.password ? `${id}-password-error` : undefined"
        />
        <p v-if="passwordError" :id="`${id}-password-error`" class="login__field-error">{{ passwordError }}</p>
      </div>
      <!-- 서버 오류(아이디·비밀번호 틀림, 시도 제한)를 읽어 줄 알림 영역. 처음부터 두고 내용만 바꿉니다. -->
      <p :id="`${id}-error`" role="alert" class="login__error">{{ error ?? '' }}</p>
      <HudButton type="submit" variant="primary" :disabled="isPending">
        {{ isPending ? '로그인하는 중…' : '로그인' }}
      </HudButton>
    </form>

    <section class="login__demo" :aria-labelledby="`${id}-demo`">
      <h2 :id="`${id}-demo`" class="login__demo-title">데모 계정으로 바로 로그인</h2>
      <p class="login__demo-note">
        모든 계정의 비밀번호는 <code>{{ DEMO_PASSWORD }}</code>입니다. 관제 요원은 {{ FLEET_SIZE }}대 전체를, 회원은 자기 탈것만 봅니다.
      </p>
      <ul>
        <!-- 계정마다 바로 로그인 버튼. '(으)로 로그인'은 화면에는 숨기고 화면 낭독기만 읽습니다(visually-hidden). -->
        <li v-for="account in DEMO_ACCOUNTS" :key="account.login">
          <HudButton :disabled="isPending" @click="useDemo(account.login)"> {{ account.name }}<span class="visually-hidden">(으)로 로그인</span> </HudButton>
          <span class="login__demo-desc">
            <code>{{ account.login }}</code> · {{ account.description }}
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.login {
  display: grid;
  gap: var(--space-8);
}

.login__form {
  display: grid;
  gap: var(--space-4);
}

.login__field {
  display: grid;
  gap: var(--space-2);
}

.login__field label {
  font-size: 0.875rem;
}

.login__field input {
  min-height: 3rem;
  padding: 0 var(--space-3);
  border: 1px solid var(--color-line-strong);
  border-radius: 0;
  background: var(--color-surface-raised);
  font-size: 1rem;
}

.login__field input:focus-visible {
  /* 초점 표시는 지우지 않고 테두리 색으로 한 번 더 강조합니다(외곽선은 base.css의 :focus-visible). */
  border-color: var(--color-crimson-text);
}

.login__field input[aria-invalid='true'] {
  border-color: var(--color-critical);
}

.login__field-error,
.login__error {
  font-size: 0.875rem;
  color: var(--color-critical);
}

/* 오류가 없을 때는 빈 줄 간격도 남기지 않습니다. */
.login__error:empty {
  display: none;
}

.login__demo {
  display: grid;
  gap: var(--space-3);
  padding-top: var(--space-6);
  border-top: 1px solid var(--color-line);
}

.login__demo-title {
  font-size: 1.125rem;
}

.login__demo-note,
.login__demo-desc {
  font-size: 0.875rem;
  color: var(--color-text-muted);
}

.login__demo ul {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.login__demo li {
  display: grid;
  grid-template-columns: 9rem 1fr;
  align-items: center;
  gap: var(--space-3);
}

code {
  font-family: var(--font-mono);
  color: var(--color-text);
}
</style>
