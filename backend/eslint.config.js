const js = require('@eslint/js');
const globals = require('globals');
const security = require('eslint-plugin-security');
const sonarjs = require('eslint-plugin-sonarjs');
const prettier = require('eslint-config-prettier');

module.exports = [
  { ignores: ['coverage/**', 'node_modules/**', 'uploads/**'] },
  js.configs.recommended,
  security.configs.recommended,
  sonarjs.configs.recommended,
  prettier,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_|next', ignoreRestSiblings: true }],
      'no-console': 'warn',
      complexity: ['error', 15],
      'sonarjs/cognitive-complexity': ['error', 15],
      'security/detect-object-injection': 'off', // noisy for array/object index access
      'security/detect-non-literal-fs-filename': 'off', // paths are built from validated keys
      'sonarjs/no-duplicate-string': ['warn', { threshold: 5 }],
    },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } },
    rules: {
      'sonarjs/no-duplicate-string': 'off',
      'sonarjs/no-hardcoded-passwords': 'off',
      'sonarjs/no-hardcoded-secrets': 'off',
      'sonarjs/pseudo-random': 'off',
      'sonarjs/no-clear-text-protocols': 'off',
      'no-console': 'off',
    },
  },
  {
    files: ['scripts/**/*.js'],
    rules: {
      'no-console': 'off',
      'sonarjs/no-hardcoded-passwords': 'off',
      'sonarjs/cognitive-complexity': 'off', // one-off seed script, not production code
      complexity: 'off',
    },
  },
];
