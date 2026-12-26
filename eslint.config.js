/**
 * ESLint flat config (QA-03) — app, domain, UI, server, scripts e testes.
 * Prettier: eslint-config-prettier desliga regras de estilo conflitantes.
 * Rode: npm run lint
 */

import prettier from 'eslint-config-prettier';

const sharedRules = {
  'no-undef': 'error',
  'no-unused-vars': [
    'error',
    {
      argsIgnorePattern: '^_',
      varsIgnorePattern: '^_',
      caughtErrorsIgnorePattern: '^_',
    },
  ],
  'no-var': 'error',
  'prefer-const': 'error',
  eqeqeq: ['error', 'smart'],
  'no-throw-literal': 'error',
  'no-unreachable': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-constant-binary-expression': 'error',
  'no-self-assign': 'error',
  'no-useless-assignment': 'error',
};

const sharedIsoGlobals = {
  console: 'readonly',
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
  atob: 'readonly',
  btoa: 'readonly',
  TextEncoder: 'readonly',
  TextDecoder: 'readonly',
};

const nodeGlobals = {
  ...sharedIsoGlobals,
  process: 'readonly',
  Buffer: 'readonly',
};

const domainGlobals = {
  ...sharedIsoGlobals,
  crypto: 'readonly',
  structuredClone: 'readonly',
  localStorage: 'readonly',
  sessionStorage: 'readonly',
};

const browserGlobals = {
  ...sharedIsoGlobals,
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
  Image: 'readonly',
  File: 'readonly',
  Event: 'readonly',
};

const testGlobals = {
  ...browserGlobals,
  ...nodeGlobals,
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
    files: ['js/domain/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: domainGlobals,
    },
    rules: sharedRules,
  },
  {
    files: ['js/ui/**/*.js', 'js/app.js', 'js/app/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: browserGlobals,
    },
    rules: sharedRules,
  },
  {
    files: ['js/domain/heicPhoto.js', 'js/domain/photo.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...domainGlobals,
        document: 'readonly',
        Image: 'readonly',
        File: 'readonly',
      },
    },
    rules: sharedRules,
  },
  {
    files: ['scripts/**/*.mjs', 'eslint.config.js'],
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
      globals: testGlobals,
    },
    rules: sharedRules,
  },
  prettier,
];
