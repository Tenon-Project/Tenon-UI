module.exports = {
  root: true,
  env: {
    node: true,
    browser: true,
    es2021: true,
  },
  extends: [
    'plugin:vue/vue3-essential',
    'eslint:recommended',
  ],
  parser: 'vue-eslint-parser',
  plugins: ['@typescript-eslint'],
  overrides: [{
    files: ['*.ts', '*.vue'],
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': 'error',
      // Vuetify 3 的表格单元格插槽名本身带点号（`#item.name`），
      // vue3-essential 默认不允许插槽修饰符，会把它判成非法语法。
      'vue/valid-v-slot': ['error', { allowModifiers: true }],
    },
  }],
  parserOptions: {
    parser: '@typescript-eslint/parser',
    sourceType: 'module',
  },
}
