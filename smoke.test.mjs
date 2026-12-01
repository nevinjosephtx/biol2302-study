// Smoke test: every function call in the app modules must resolve to something declared
// in that module, an import, or a JS builtin. Catches typos such as `opts(` for `optionsMarkup(`.
// Static fallback: no DOM stub is needed, and app.mjs starts itself on import.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const MODULES = ['app.mjs', 'guide.mjs', 'slides.mjs', 'practice.mjs'];

const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'typeof', 'await', 'async',
  'function', 'new', 'delete', 'void', 'in', 'of', 'do', 'else', 'case', 'throw', 'with', 'super', 'import',
  'export', 'yield', 'class', 'extends', 'default', 'try', 'finally', 'break', 'continue', 'instanceof',
  'get', 'set', 'static', 'from', 'as']);

const GLOBALS = new Set(['Array', 'Object', 'String', 'Number', 'Boolean', 'Math', 'JSON', 'Date', 'Set', 'Map',
  'WeakMap', 'WeakSet', 'Promise', 'Error', 'TypeError', 'RangeError', 'Symbol', 'RegExp', 'Function', 'Reflect',
  'Proxy', 'BigInt', 'Intl', 'Blob', 'URL', 'Response', 'Uint8Array', 'ArrayBuffer', 'parseInt', 'parseFloat',
  'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI', 'console',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'structuredClone', 'fetch',
  'document', 'window', 'localStorage', 'alert', 'confirm', 'FormData', 'TextDecoder', 'TextEncoder',
  'DecompressionStream', 'CompressionStream', 'Request', 'Headers', 'Event', 'CustomEvent', 'Image', 'Audio',
  'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'crypto', 'atob', 'btoa',
  'AbortController', 'Notification', 'navigator', 'location', 'history', 'performance']);

// Returns the source with comments, string contents, regex bodies and template text blanked out.
// Code inside ${...} template expressions is kept, since that is where render helpers are called.
function codeOnly(src) {
  const blank = ch => (ch === '\n' ? '\n' : ' ');
  const out = [];
  const stack = [{ type: 'code', depth: 0 }];
  let prev = ''; // previous significant token, used to tell a regex literal from division
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    const ctx = stack[stack.length - 1];
    if (ctx.type === 'tpl') {
      if (c === '\\') { out.push(' ', ' '); i += 2; continue; }
      if (c === '`') { stack.pop(); out.push(' '); prev = '"'; i++; continue; }
      if (c === '$' && next === '{') { stack.push({ type: 'expr', depth: 0 }); out.push(' ', ' '); prev = '{'; i += 2; continue; }
      out.push(blank(c)); i++; continue;
    }
    if (c === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') { out.push(' '); i++; }
      continue;
    }
    if (c === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? src.length : end + 2;
      for (; i < stop; i++) out.push(blank(src[i]));
      continue;
    }
    if (c === '"' || c === "'") {
      out.push(c); i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\') { out.push(' ', ' '); i += 2; continue; }
        out.push(blank(src[i])); i++;
      }
      out.push(c); i++; prev = '"';
      continue;
    }
    if (c === '`') { stack.push({ type: 'tpl' }); out.push(' '); i++; continue; }
    if (c === '/' && (prev === '' || /^[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) ||
        ['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'await', 'yield'].includes(prev))) {
      out.push(' '); i++;
      let inClass = false;
      while (i < src.length && src[i] !== '\n') {
        if (src[i] === '\\') { out.push(' ', ' '); i += 2; continue; }
        if (src[i] === '[') inClass = true;
        else if (src[i] === ']') inClass = false;
        else if (src[i] === '/' && !inClass) break;
        out.push(' '); i++;
      }
      out.push(' '); i++;
      while (i < src.length && /[a-z]/i.test(src[i])) { out.push(' '); i++; }
      prev = '0';
      continue;
    }
    if (c === '{') { ctx.depth++; out.push(c); prev = c; i++; continue; }
    if (c === '}') {
      if (ctx.type === 'expr' && ctx.depth === 0) { stack.pop(); out.push(' '); prev = '"'; i++; continue; }
      ctx.depth--; out.push(c); prev = c; i++; continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < src.length && /[\w$]/.test(src[j])) j++;
      out.push(src.slice(i, j)); prev = src.slice(i, j); i = j; continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && /[\w.]/.test(src[j])) j++;
      out.push(src.slice(i, j)); prev = '0'; i = j; continue;
    }
    out.push(c);
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out.join('');
}

// Names that a module declares: functions, variables, parameters, methods and imports.
// Scope is coarse (whole module), which is enough for a smoke check.
function declaredNames(code) {
  const names = new Set();
  const add = text => { for (const m of text.matchAll(/[A-Za-z_$][\w$]*/g)) names.add(m[0]); };
  for (const m of code.matchAll(/\bfunction\b\s*\*?\s*([\w$]*)\s*\(([^)]*)\)/g)) {
    if (m[1]) names.add(m[1]);
    add(m[2]);
  }
  for (const m of code.matchAll(/\b(?:const|let|var|class)\s+([\w$]+)/g)) names.add(m[1]);
  for (const m of code.matchAll(/\b(?:const|let|var)\s*([[{][^\]}]*[\]}])/g)) add(m[1]);
  for (const m of code.matchAll(/\bcatch\s*\(\s*([\w$]+)\s*\)/g)) names.add(m[1]);
  for (const m of code.matchAll(/\(([^()]*)\)\s*=>/g)) add(m[1]);
  for (const m of code.matchAll(/([A-Za-z_$][\w$]*)\s*=>/g)) names.add(m[1]);
  for (const m of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(([^()]*)\)\s*\{/g)) {
    if (KEYWORDS.has(m[1])) continue;
    names.add(m[1]);
    add(m[2]);
  }
  for (const m of code.matchAll(/import\s*\{([^}]*)\}\s*from/g)) {
    for (const part of m[1].split(',')) {
      const pieces = part.trim().split(/\s+as\s+/);
      const local = (pieces[1] ?? pieces[0]).trim();
      if (local) names.add(local);
    }
  }
  for (const m of code.matchAll(/import\s+([A-Za-z_$][\w$]*)\s*(?:,|from)/g)) names.add(m[1]);
  return names;
}

// Every identifier called as `name(` (not as a method `.name(`), with its line number.
function calledNames(code) {
  const calls = [];
  for (const m of code.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) {
    const line = code.slice(0, m.index).split('\n').length;
    calls.push({ name: m[1], line });
  }
  return calls;
}

function undefinedCalls(source) {
  const code = codeOnly(source);
  const declared = declaredNames(code);
  return calledNames(code)
    .filter(({ name }) => !declared.has(name) && !GLOBALS.has(name) && !KEYWORDS.has(name));
}

test('checker flags a call to an undeclared helper inside a template expression', () => {
  const sample = 'const render = () => `<select>${optionsMarkup([[1, "a"]], 1)}</select>`;\n';
  const found = undefinedCalls(sample).map(c => c.name);
  assert.deepEqual(found, ['optionsMarkup']);
});

test('checker accepts declared helpers, parameters, methods and builtins', () => {
  const sample = [
    "import { helper as h } from './x.mjs';",
    'function render(items) {',
    '  const esc = v => String(v);',
    '  const { a, b } = items;',
    '  return `${h(a)} ${esc(b)} ${Math.max(1, 2)} ${items.map(x => x)}`;',
    '}',
    'const obj = { build(x) { return x; } };',
    'const re = /\\(([^)]*)\\)/; // not a call: text (inside) comment(',
    'render(obj.build(1));',
    '',
  ].join('\n');
  assert.deepEqual(undefinedCalls(sample), []);
});

for (const file of MODULES) {
  test(`${file}: every called identifier is declared in the module or is a builtin`, () => {
    const source = readFileSync(path.join(here, file), 'utf8');
    const missing = undefinedCalls(source);
    const report = missing.map(({ name, line }) => `${file}:${line} calls undeclared ${name}(`);
    assert.deepEqual(report, []);
  });
}
