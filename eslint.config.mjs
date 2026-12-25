import globals from 'globals';
import js from '@eslint/js';
import { readFileSync } from 'node:fs';
import { parse } from 'espree';

// Classic browser scripts share the top-level bindings loaded by index.html.
const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const scripts = Array.from(html.matchAll(/<script src="([^"]+)"/g), (m) => m[1]);
const shared = {};
for (const name of scripts) {
  const script = parse(readFileSync(new URL(name, import.meta.url), 'utf8'), { ecmaVersion: 'latest' });
  for (const declaration of script.body) {
    if (declaration.type === 'FunctionDeclaration') shared[declaration.id.name] = 'readonly';
    if (declaration.type === 'VariableDeclaration')
      for (const v of declaration.declarations)
        if (v.id.name) shared[v.id.name] = declaration.kind === 'const' ? 'readonly' : 'writable';
  }
}
export default [
  { ignores: ['node_modules/**'] },
  js.configs.recommended,
  {
    files: scripts,
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...shared } },
    rules: {
      'no-redeclare': ['error', { builtinGlobals: false }],
      'no-unused-vars': ['error', { vars: 'local', args: 'after-used', caughtErrors: 'none' }],
    },
  },
  { files: ['sw.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['archive-store.js'], languageOptions: { globals: globals.browser } },
  {
    files: ['*.mjs', 'tools/**/*.cjs', 'tests/**/*.cjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser, ...shared } },
    rules: { 'no-unused-vars': ['error', { caughtErrors: 'none' }] },
  },
];
