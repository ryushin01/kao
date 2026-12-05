import withNuxt from './.nuxt/eslint.config.mjs'
import prettier from 'eslint-config-prettier'
import vueA11y from 'eslint-plugin-vuejs-accessibility'

export default withNuxt(
  {
    ignores: ['.output/**', '.nuxt/**', 'storybook-static/**', 'playwright-report/**', 'test-results/**', 'coverage/**', '.lighthouseci/**', '.cache/**'],
  },
  // 접근성 규칙: eslint-plugin-vuejs-accessibility recommended
  vueA11y.configs['flat/recommended'],
  {
    // 라벨은 `for`+`id`로 잇거나 입력칸을 안에 넣는 방식 중 하나면 충분합니다(WCAG 1.3.1, 3.3.2).
    files: ['**/*.vue'],
    rules: {
      'vuejs-accessibility/label-has-for': ['error', { required: { some: ['nesting', 'id'] } }],
    },
  },
  // 서식 관련 ESLint 규칙을 끄는 설정이라 항상 마지막에 둡니다(서식은 Prettier가 맡음).
  prettier,
)
