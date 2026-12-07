<script setup lang="ts">
// [파일 설명] 새 문제와 조치 결과를 화면 낭독기에 알립니다(눈에는 보이지 않는 알림 영역). 0.5초마다 오는 수치 변화는 알리지 않습니다.
// 위험 등급의 새 문제와 조치 실패(차량이 적용하지 못했거나 응답이 없음)는 바로 다시 조치해야 하므로 role="alert"(끼어들어 읽음),
// 나머지는 role="status"(하던 말을 마친 뒤 읽음)로 보냅니다.
import { onBeforeUnmount, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { FleetFrame } from '@shared/api'
import { MODEL_PROFILES } from '@entities/vehicle'

const props = defineProps<{ frame: FleetFrame | null }>()

// 두 알림 영역에 넣을 글자
const politeMessage = ref('')
const urgentMessage = ref('')
// 이미 본 문제(id:심각도)와 기록 id. 처음 프레임은 '이미 있던 것'으로만 기억하고 알리지 않습니다(null로 구별).
let knownIssues: Set<string> | null = null
let knownLog: Set<string> | null = null

/**
 * 같은 글자를 다시 넣으면 화면 낭독기가 바뀐 것으로 보지 않습니다(같은 조치가 또 응답 없음으로 끝난 경우 등).
 * 영역을 먼저 비우고, 잠시 뒤 새 글자를 넣어 매번 읽히게 합니다. 그 사이 새 알림이 오면 앞의 것은 버립니다.
 */
const RESTORE_DELAY = 100
// 영역마다 기다리는 타이머(Map의 열쇠로 ref 자체를 씁니다)
const pending = new Map<Ref<string>, ReturnType<typeof setTimeout>>()
function announce(region: Ref<string>, message: string) {
  clearTimeout(pending.get(region))
  region.value = ''
  pending.set(
    region,
    setTimeout(() => {
      pending.delete(region)
      region.value = message
    }, RESTORE_DELAY),
  )
}
// 화면을 떠나면 남은 타이머를 지웁니다.
onBeforeUnmount(() => pending.forEach((timer) => clearTimeout(timer)))

// 프레임이 바뀔 때마다 새로 생긴 것만 골라 알립니다.
watch(
  () => props.frame,
  (frame) => {
    if (!frame) return
    const issues = frame.vehicles.flatMap((vehicle) => vehicle.issues.map((issue) => ({ issue, name: MODEL_PROFILES[vehicle.modelId].shortName })))
    // 심각도까지 열쇠에 넣어, 경고가 위험으로 올라가면 새 문제로 보고 다시 알립니다.
    const escalated = issues.filter(({ issue }) => issue.status !== 'resolved').map(({ issue }) => `${issue.id}:${issue.severity}`)
    if (knownIssues && knownLog) {
      // 처음 본 열린 문제
      const fresh = issues.filter(({ issue }) => issue.status !== 'resolved' && !knownIssues!.has(`${issue.id}:${issue.severity}`))
      const critical = fresh.filter(({ issue }) => issue.severity === 'critical')
      const warning = fresh.filter(({ issue }) => issue.severity === 'warning')
      // 처음 본 기록
      const newEntries = frame.log.filter((entry) => !knownLog!.has(entry.id))
      const failed = newEntries.filter((entry) => entry.phase === 'failed')
      const urgent = [...critical.map(({ issue, name }) => `위험: ${name} ${issue.title}`), ...failed.map((entry) => `실패: ${entry.message}`)]
      if (urgent.length) announce(urgentMessage, urgent.join('. '))
      const completed = newEntries.filter((entry) => entry.phase === 'completed')
      const polite = [...warning.map(({ issue, name }) => `경고: ${name} ${issue.title}`), ...completed.map((entry) => entry.message)]
      if (polite.length) announce(politeMessage, polite.join('. '))
    }
    // 다음 비교를 위해 지금 본 것을 기억합니다.
    knownIssues = new Set(escalated)
    knownLog = new Set(frame.log.map((entry) => entry.id))
  },
  { immediate: true },
)
</script>

<template>
  <!-- 눈에는 숨기고(visually-hidden) 화면 낭독기만 읽습니다. -->
  <div class="visually-hidden">
    <p role="status">{{ politeMessage }}</p>
    <p role="alert">{{ urgentMessage }}</p>
  </div>
</template>
