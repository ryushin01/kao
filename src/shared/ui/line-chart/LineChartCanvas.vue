<!-- [파일 설명] ECharts로 실제 그래프를 그리는 부분입니다. LineChart.vue가 마운트한 뒤에야 받는 별도 조각이라, 무거운 ECharts가 첫 화면에 들어가지 않습니다. -->
<script setup lang="ts">
import { LineChart } from 'echarts/charts'
import { AriaComponent, DataZoomComponent, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import { shallowRef, watch } from 'vue'
import VChart from 'vue-echarts'
import type { LineChartOption } from './chart-option'

// 필요한 차트·컴포넌트만 등록합니다(트리 셰이킹: 쓰지 않는 코드는 번들에서 빠짐).
// 점이 수백 개뿐이라 Canvas 대신 SVG로 그립니다(글자가 선명하고 화면 배율이 바뀌어도 흐려지지 않음).
use([LineChart, GridComponent, TooltipComponent, MarkLineComponent, DataZoomComponent, VisualMapComponent, AriaComponent, SVGRenderer])

const props = defineProps<{
  option: LineChartOption
  /** 키보드로 고른 점. null이면 툴팁을 닫습니다. */
  activeIndex: number | null
}>()

// vue-echarts 컴포넌트 인스턴스(dispatchAction으로 툴팁을 열고 닫음). ref="chart"와 이름이 같아 템플릿 참조가 들어옵니다.
const chart = shallowRef<InstanceType<typeof VChart> | null>(null)

// 키보드로 고른 점이 바뀌면 그 점의 툴팁을 엽니다.
watch(
  () => props.activeIndex,
  (index) => {
    if (index === null) chart.value?.dispatchAction({ type: 'hideTip' })
    else chart.value?.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: index })
  },
)
</script>

<template>
  <!-- ECharts aria가 안쪽 그리기 요소에 role="img"와 요약 문장(aria-label)을 넣습니다. autoresize는 부모 크기에 맞춰 다시 그립니다. -->
  <VChart ref="chart" class="chart-canvas" :option="option" :init-options="{ renderer: 'svg' }" autoresize />
</template>

<style scoped>
.chart-canvas {
  display: block;

  /* 부모(.chart__plot, 높이 18rem)를 꽉 채웁니다. */
  width: 100%;
  height: 100%;
}
</style>
