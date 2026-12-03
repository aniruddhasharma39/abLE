import path from 'node:path';
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import globals from 'globals';
import importPlugin from 'eslint-plugin-import';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactPlugin from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const crossPackageRestriction = [
  'error',
  {
    patterns: [
      {
        group: ['**/shared/**', '../shared*', '../../shared*', '../backend*', '../frontend*'],
        message: 'Import across workspace packages via package name (e.g. @divyang/shared) only.',
      },
    ],
  },
];

const commonIgnores = {
  ignores: [
    '**/node_modules/**',
    '**/dist/**',
    '**/build/**',
    '**/coverage/**',
    '**/.turbo/**',
    '**/playwright-report/**',
    '**/test-results/**',
    '**/dev-dist/**',
  ],
};

function baseRules(packageDirs, devDepsAllowed) {
  return {
    'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    'no-restricted-imports': crossPackageRestriction,
    'import/no-extraneous-dependencies': [
      'error',
      {
        packageDir: packageDirs,
        devDependencies: devDepsAllowed,
      },
    ],
  };
}

export function createWorkspaceConfig(workspaceName) {
  const wsDir = path.join(rootDir, workspaceName);
  const pkgDirs = [wsDir, rootDir];

  const configs = [
    commonIgnores,
    js.configs.recommended,
    {
      plugins: {
        import: importPlugin,
      },
      languageOptions: {
        ecmaVersion: 2025,
        sourceType: 'module',
        globals: {
          ...globals.node,
        },
      },
      rules: baseRules(pkgDirs, true),
    },
    {
      files: ['src/**/*.js', 'src/**/*.jsx'],
      rules: baseRules(pkgDirs, false),
    },
  ];

  if (workspaceName === 'frontend') {
    configs.push({
      files: ['src/**/*.{js,jsx}', 'test/**/*.{js,jsx}'],
      plugins: {
        react: reactPlugin,
        'react-hooks': reactHooks,
        'jsx-a11y': jsxA11y,
      },
      languageOptions: {
        parserOptions: {
          ecmaFeatures: { jsx: true },
        },
        globals: {
          ...globals.browser,
        },
      },
      settings: {
        react: {
          version: 'detect',
        },
      },
      rules: {
        ...reactPlugin.configs.recommended.rules,
        ...reactPlugin.configs['jsx-runtime'].rules,
        ...reactHooks.configs.recommended.rules,
        ...jsxA11y.configs.recommended.rules,
        'react/prop-types': 'off',
      },
    });
  }

  return configs;
}

// Root fallback config when running `eslint` directly at repo root.
export default [
  commonIgnores,
  js.configs.recommended,
  {
    plugins: {
      import: importPlugin,
    },
    languageOptions: {
      ecmaVersion: 2025,
      sourceType: 'module',
      globals: {
        ...globals.node,
      },
    },
    rules: baseRules([rootDir], true),
  },
];
