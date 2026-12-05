// dsh-remote-workspace — pure preview-shape helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extensionOf, baseNameOf, isMarkdownPath, isHtmlPath, isJsonlPath,
  languageForPath, codeFenceFor,
} from '../src/files/preview.js';

test('extensionOf/baseNameOf: dots, dotfiles and separators', () => {
  assert.equal(extensionOf('/a/b/README.md'), 'md');
  assert.equal(extensionOf('src/index.TSX'), 'tsx');
  assert.equal(extensionOf('.gitignore'), '');
  assert.equal(extensionOf('a/b/.env'), '');
  assert.equal(extensionOf('a.b/c'), '');
  assert.equal(extensionOf('a.b/c.'), '');
  assert.equal(baseNameOf('/a/b/README.md'), 'README.md');
  assert.equal(baseNameOf('a\\b\\c.txt'), 'c.txt');
});

test('path classification', () => {
  assert.equal(isMarkdownPath('a.md'), true);
  assert.equal(isMarkdownPath('a.markdown'), true);
  assert.equal(isMarkdownPath('a.txt'), false);
  assert.equal(isHtmlPath('a.html'), true);
  assert.equal(isHtmlPath('a.htm'), true);
  assert.equal(isJsonlPath('a.jsonl'), true);
  assert.equal(isJsonlPath('a.ndjson'), true);
});

test('languageForPath covers names and extensions', () => {
  assert.equal(languageForPath('src/index.js'), 'javascript');
  assert.equal(languageForPath('src/types.ts'), 'typescript');
  assert.equal(languageForPath('a.py'), 'python');
  assert.equal(languageForPath('Dockerfile'), 'dockerfile');
  assert.equal(languageForPath('Makefile'), 'makefile');
  assert.equal(languageForPath('notes.txt'), '');
  assert.equal(languageForPath('log.jsonl'), 'json');
  assert.equal(languageForPath('noext'), '');
});

test('codeFenceFor is safe and language-tagged', () => {
  assert.equal(codeFenceFor('a.ts', 'const x = 1;'), '```typescript\nconst x = 1;\n```');
  assert.equal(codeFenceFor('a.js', 'a\n'), '```javascript\na\n```');
  assert.equal(codeFenceFor('notes.txt', 'hello'), '```\nhello\n```');
  // Content cannot close the fence early.
  const content = 'line\n```\ninside\n````\nend';
  const fenced = codeFenceFor('a.js', content);
  assert.ok(fenced.startsWith('`````javascript\n'));
  assert.ok(fenced.endsWith('\n`````'));
  assert.equal(codeFenceFor('a.md', ''), '```markdown\n```');
});
