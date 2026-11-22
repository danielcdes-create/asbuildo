/**
 * ESLint flat config (QA-03) — app, domain, UI, server, scripts e testes.
 * Prettier: eslint-config-prettier desliga regras de estilo conflitantes.
 * Rode: npm run lint
 */

import prettier from 'eslint-config-prettier';

const sharedRules = {
  'no-undef': 'error',
  'no-unused-vars': [
    'warn',
    {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
      caughtErrorsIgnorePattern: '^_',
    },
  ],
  'no-var': 'error',
  'prefer-const': 'warn',
  eqeqeq: ['warn', 'smart'],
  'no-throw-literal': 'error',
};

const nodeGlobals = {
  console: 'readonly',
  process: 'readonly',
  Buffer: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  globalThis: 'readonly',
  URL: 'readonly',
  Blob: 'readonly',
  FileReader: 'readonly',
  fetch: 'readonly',
  AbortSignal: 'readonly',
  AbortController: 'readonly',
  Response: 'readonly',
  Request: 'readonly',
  Headers: 'readonly',
  StorageEvent: 'readonly',
  caches: 'readonly',
};

const browserGlobals = {
  ...nodeGlobals,
  document: 'readonly',
  window: 'readonly',
  localStorage: 'readonly',
  sessionStorage: 'readonly',
  navigator: 'readonly',
  location: 'readonly',
  HTMLElement: 'readonly',
  HTMLInputElement: 'readonly',
  HTMLButtonElement: 'readonly',
  confirm: 'readonly',
  alert: 'readonly',
  prompt: 'readonly',
  atob: 'readonly',
  btoa: 'readonly',
  Image: 'readonly',
  File: 'readonly',
  Event: 'readonly',
  TextEncoder: 'readonly',
  TextDecoder: 'readonly',
};

const swGlobals = {
  self: 'readonly',
  caches: 'readonly',
  crypto: 'readonly',
  fetch: 'readonly',
  Request: 'readonly',
  Response: 'readonly',
  Headers: 'readonly',
  URL: 'readonly',
  importScripts: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  console: 'readonly',
};

export default [
  {
    ignores: [
      'node_modules/**',
      '**/sw-precache.js',
      'coverage/**',
      'test/fixtures/**',
      'dist-tauri/**',
      'src-tauri/**',
    ],
  },
  {
    files: ['sw.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: swGlobals,
    },
    rules: sharedRules,
  },
  {
    files: ['js/domain/**/*.js', 'js/ui/**/*.js', 'js/app.js', 'js/app/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: browserGlobals,
    },
    rules: sharedRules,
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: nodeGlobals,
    },
    rules: sharedRules,
  },
  {
    files: ['test/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: browserGlobals,
    },
    rules: sharedRules,
  },
  prettier,
];
