<script setup lang="ts">
import { LineChart } from 'echarts/charts'
import { AriaComponent, DataZoomComponent, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { SVGRenderer } from 'echarts/renderers'
import { shallowRef, watch } from 'vue'
import VChart from 'vue-echarts'
import type { LineChartOption } from './chart-option'

// 필요한 차트·컴포넌트만 등록합니다(트리 셰이킹). 이 파일은 그래프가 있는 화면에서 마운트한 뒤에야 받습니다(LineChart.vue).
// 점이 수백 개뿐이라 SVG로 그립니다(글자가 선명하고 화면 배율이 바뀌어도 흐려지지 않음).
use([LineChart, GridComponent, TooltipComponent, MarkLineComponent, DataZoomComponent, VisualMapComponent, AriaComponent, SVGRenderer])

const props = defineProps<{
  option: LineChartOption
  /** 키보드로 고른 점. null이면 툴팁을 닫습니다. */
  activeIndex: number | null
}>()

const chart = shallowRef<InstanceType<typeof VChart> | null>(null)

watch(
  () => props.activeIndex,
  (index) => {
    if (index === null) chart.value?.dispatchAction({ type: 'hideTip' })
    else chart.value?.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: index })
  },
)
</script>

<template>
  <!-- ECharts aria가 안쪽 그리기 요소에 role="img"와 요약 문장(aria-label)을 넣습니다. -->
  <VChart ref="chart" class="chart-canvas" :option="option" :init-options="{ renderer: 'svg' }" autoresize />
</template>

<style scoped>
.chart-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
