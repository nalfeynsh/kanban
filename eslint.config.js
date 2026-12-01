import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'dist-native',
    'native-android/**',
    'artifacts',
    'android/**/build/**',
    'android/app/src/main/assets/public/**',
    'android/capacitor-cordova-android-plugins/**',
    'ios/App/App/public/**',
    'ios/App/Pods/**',
    'ios/App/build/**',
  ]),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    files: ['server.js'],
    languageOptions: {
      globals: globals.node,
    },
  },
])
