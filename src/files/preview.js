// dsh-remote-workspace — pure preview-shape helpers shared by the client
// bundle (which inlines a verbatim copy) and node tests.

/** Lowercase extension of a path, without the dot; '' when there is none. */
export function extensionOf(path) {
  const base = String(path == null ? '' : path).replace(/\\/g, '/').split('/').pop() || '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

/** Basename of a POSIX-ish path. */
export function baseNameOf(path) {
  return String(path == null ? '' : path).replace(/\\/g, '/').split('/').pop() || '';
}

export function isMarkdownPath(path) {
  const ext = extensionOf(path);
  return ext === 'md' || ext === 'markdown';
}

export function isHtmlPath(path) {
  const ext = extensionOf(path);
  return ext === 'html' || ext === 'htm';
}

export function isJsonlPath(path) {
  const ext = extensionOf(path);
  return ext === 'jsonl' || ext === 'ndjson';
}

/** Markdown code-fence language for a path ('' = plain text). */
export function languageForPath(path) {
  const ext = extensionOf(path);
  const base = baseNameOf(path).toLowerCase();
  if (base === 'dockerfile' || base.endsWith('.dockerfile')) return 'dockerfile';
  if (base === 'makefile' || base === 'gnumakefile') return 'makefile';
  if (base === 'cmakelists.txt') return 'cmake';
  const map = {
    md: 'markdown', markdown: 'markdown',
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
    ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
    json: 'json', jsonc: 'json', json5: 'json', jsonl: 'json', ndjson: 'json',
    py: 'python', pyw: 'python', rb: 'ruby', go: 'go', rs: 'rust',
    java: 'java', kt: 'kotlin', kts: 'kotlin', scala: 'scala', groovy: 'groovy',
    c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp',
    cs: 'csharp', fs: 'fsharp', php: 'php', swift: 'swift', m: 'objectivec',
    sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'bash', ksh: 'bash',
    ps1: 'powershell', bat: 'batch', cmd: 'batch',
    yaml: 'yaml', yml: 'yaml', toml: 'toml', ini: 'ini', conf: 'ini', cfg: 'ini',
    sql: 'sql', css: 'css', scss: 'scss', sass: 'sass', less: 'less',
    xml: 'xml', svg: 'xml', xsl: 'xml',
    lua: 'lua', pl: 'perl', pm: 'perl', r: 'r', dart: 'dart',
    vue: 'vue', svelte: 'svelte', proto: 'protobuf', graphql: 'graphql', gql: 'graphql',
    ex: 'elixir', exs: 'elixir', erl: 'erlang', hs: 'haskell', clj: 'clojure',
    tex: 'latex', diff: 'diff', patch: 'diff', env: 'bash', gitignore: 'gitignore',
    tf: 'hcl', hcl: 'hcl', nix: 'nix', zig: 'zig', v: 'verilog', vhd: 'vhdl',
  };
  return map[ext] || '';
}

/**
 * Wrap text in a Markdown fenced code block so the Markdown renderer
 * syntax-highlights it. The fence is longer than any line-start backtick run in
 * the content, so the content cannot close it early.
 */
export function codeFenceFor(path, text) {
  const body = String(text == null ? '' : text);
  let longest = 0;
  for (const line of body.split('\n')) {
    const match = /^(`{3,})/.exec(line);
    if (match) longest = Math.max(longest, match[1].length);
  }
  const fence = '`'.repeat(Math.max(3, longest + 1));
  const language = languageForPath(path);
  const trailing = body.endsWith('\n') || body.length === 0 ? '' : '\n';
  return fence + language + '\n' + body + trailing + fence;
}
