// Runs the real mfox compiler (`mfox check`) and reads its messages, either as text:
//
//   error: message
//     --> file.mfox:47:14
//      |
//   47 |     io.print(p.name);
//      |              ^^^ optional note
//
// or as JSON Lines with `check --json`. Does not depend on VS Code (testable with Node).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawnSync } = require('child_process');

// Turns the text output of the compiler into diagnostics.
// Lines and columns of the compiler start at 1; columns count characters (code points).
function parseText(output) {
  const res = [];
  let current = null;
  for (const line of output.split(/\r?\n/)) {
    let m;
    if ((m = /^(error|warning)\s?: (.*)$/.exec(line))) {
      current = { severity: m[1], message: m[2], line: null, col: null, length: 1 };
      res.push(current);
    } else if (current && (m = /^\s*--> .*:(\d+):(\d+)\s*$/.exec(line))) {
      current.line = +m[1]; current.col = +m[2];
    } else if (current && current.line !== null && (m = /^\s*\| ?([ \t]*)(\^+)(?: (.*))?$/.exec(line))) {
      current.length = m[2].length;
      if (m[3]) current.message += ` (${m[3]})`;
      current = null;
    }
  }
  return res;
}

// Output of `mfox check --json`: one JSON object per line.
//   {"kind":"diagnostic", file, line, column, end_line, end_column (excluded), severity, message, notes, doc}
//   {"kind":"notice", the same keys, "severity":"notice"}   (mfox 1.3: naming conventions, never blocking)
//   {"kind":"errors", file, line, column, function, signature, errors, any, any_reason}
// Unknown keys and kinds are ignored. A diagnostic of another file (an imported module) is put at
// the top of the document, with its position.
function parseJson(output, checkedFile) {
  const messages = [], errors = [];
  const same = f => !f || !checkedFile || path.resolve(f) === path.resolve(checkedFile);
  for (const line of output.split(/\r?\n/)) {
    if (!line.startsWith('{')) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.kind === 'diagnostic' || o.kind === 'notice') {
      let message = String(o.message || '');
      for (const n of o.notes || []) message += `\nnote: ${n}`;
      const severity = o.kind === 'notice' ? 'notice' : (o.severity === 'error' ? 'error' : 'warning');
      const m = { severity, message,
        line: o.line || null, col: o.column || 1, length: 1, endLine: o.end_line || null, endCol: o.end_column || null,
        doc: typeof o.doc === 'string' ? o.doc : null };
      if (!same(o.file)) {
        m.message = `${path.basename(o.file)}:${o.line}:${o.column}: ${m.message}`;
        m.line = null;
      }
      messages.push(m);
    } else if (o.kind === 'errors') {
      errors.push({ fn: String(o.function || ''), signature: String(o.signature || ''),
        errors: o.errors || [], any: !!o.any, reason: o.any_reason || '',
        line: o.line, here: same(o.file), file: o.file ? path.basename(o.file) : '' });
    }
  }
  return { messages, errors };
}

// Markdown "can fail" text for a function named `word` (null if none has this name).
// The functions of the checked file come first; those of an imported module are marked.
function errorsText(errors, word) {
  const found = errors.filter(e => e.fn === word || e.fn.endsWith('.' + word))
    .sort((a, b) => (b.here - a.here));
  if (!found.length) return null;
  const several = found.length > 1;
  return found.map(e => {
    const who = several || !e.here ? `\`${e.fn}\`${e.here ? '' : ` (${e.file})`}: ` : '';
    if (e.any) return `${who}⚠️ **Can fail**: any \`Error\`${e.reason ? ` — ${e.reason}` : ''}`;
    if (!e.errors.length) return `${who}✅ **Cannot fail** (no possible error)`;
    return `${who}⚠️ **Can fail**: ${e.errors.map(x => '`' + x + '`').join(', ')}`;
  }).join('  \n');
}

// Column in characters (1 = start) -> UTF-16 position used by VS Code.
function toUtf16(lineText, charColumn) {
  let u = 0, c = 1;
  for (const ch of lineText) {
    if (c >= charColumn) break;
    u += ch.length; c++;
  }
  return u;
}

// Turns the messages into ranges { l, start, lEnd, end } (0-based, UTF-16) for a given text.
// Messages without a position (e.g. "cannot open") go on line 0.
function place(messages, text) {
  const lines = text.split('\n');
  return messages.map(m => {
    if (m.line === null) return { ...m, l: 0, lEnd: 0, start: 0, end: 0 };
    const l = Math.min(Math.max(m.line - 1, 0), lines.length - 1);
    const t = (lines[l] || '').replace(/\r$/, '');
    const start = toUtf16(t, m.col);
    if (m.endLine && m.endCol) {                 // exact range given by --json
      const lEnd = Math.min(Math.max(m.endLine - 1, l), lines.length - 1);
      const tEnd = (lines[lEnd] || '').replace(/\r$/, '');
      let end = toUtf16(tEnd, m.endCol);
      if (lEnd === l) end = Math.min(Math.max(end, start + 1), Math.max(t.length, start + 1));
      return { ...m, l, start, lEnd, end };
    }
    const end = Math.max(start + 1, toUtf16(t, m.col + m.length));
    return { ...m, l, start, lEnd: l, end: Math.min(end, Math.max(t.length, start + 1)) };
  });
}

// The compiler to run: the mfox.compiler.path setting, otherwise "mfox" from the PATH.
function findCompiler(setting) {
  return setting || 'mfox';
}

let tempDir = null;
// Checks a text (even unsaved): writes it into a temporary file and runs `mfox check`.
// callback(launchError, messages, errors); with `json`, runs `check --json` (errors: the lists of
// possible errors of each function). `key` keeps open documents apart (two files of the same name
// do not overwrite each other). If `text` is null, the saved file is checked directly.
function check(compiler, text, fileName, key, options, callback, json = false) {
  let file = fileName;
  if (text !== null) {
    if (!tempDir) tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mfox-vscode-'));
    const sub = path.join(tempDir, String(key));
    fs.mkdirSync(sub, { recursive: true });
    file = path.join(sub, path.basename(fileName || 'untitled.mfox'));
    fs.writeFileSync(file, text);
  }
  return execFile(compiler, ['check', file, ...options, ...(json ? ['--json'] : [])],
    { timeout: 10000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, LC_ALL: process.env.LC_ALL || 'C.UTF-8' } },
    (err, stdout, stderr) => {
      if (err && (err.code === 'ENOENT' || err.code === 'EACCES')) return callback(err, [], []);
      if (err && err.killed) return callback(new Error('the compiler took more than 10 s to answer'), [], []);
      if (json) {
        const r = parseJson(String(stdout), file);
        // A crash without JSON (message on stderr) stays visible.
        if (!r.messages.length && err) r.messages.push(...parseText(String(stderr)));
        return callback(null, r.messages, r.errors);
      }
      callback(null, parseText(String(stderr) + '\n' + String(stdout)), []);
    });
}

// Does the compiler know an option? (its --help is read once per executable)
const helps = new Map();
function help(compiler) {
  if (!helps.has(compiler)) {
    let t = '';
    try {
      const r = spawnSync(compiler, ['--help'], { timeout: 5000, encoding: 'utf8' });
      t = String(r.stdout) + String(r.stderr);
    } catch {}
    helps.set(compiler, t);
  }
  return helps.get(compiler);
}
const supportsRoot = c => /--root\b/.test(help(c));
const supportsJson = c => /--json\b/.test(help(c));
const supportsFmt = c => /^\s*mfox fmt\b/m.test(help(c));
const forgetHelps = () => helps.clear();

// Lays out a text with `mfox fmt -` (mfox 1.3). callback(launchError, formatted text or null).
// null: a syntax error (exit code 2, nothing on the standard output), or no answer: the text is kept.
function format(compiler, text, callback) {
  const p = execFile(compiler, ['fmt', '-'],
    { timeout: 10000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, LC_ALL: process.env.LC_ALL || 'C.UTF-8' } },
    (err, stdout, stderr) => {
      if (err && (err.code === 'ENOENT' || err.code === 'EACCES')) return callback(err, null, '');
      if (err) return callback(null, null, String(stderr).trim());
      callback(null, String(stdout), '');
    });
  p.stdin.end(text);
  return p;
}

// Root of the project for imports: the first folder, starting from the file's and going up to the
// limit (the workspace folder), from which every import of the file exists (or is in the standard
// library). Otherwise the one that resolves the most. Returns null when it is the folder of the
// file itself (what the compiler does by default).
function chooseRoot(file, text, limit, compilerExe) {
  const imports = [...text.matchAll(/^[ \t]*(?:static[ \t]+)?(?:import|from)[ \t]+([A-Za-z_][\w.]*)/gm)].map(m => m[1]);
  const startDir = path.dirname(file);
  if (!imports.length) return null;
  const libs = [];
  if (process.env.MFOX_LIB) libs.push(process.env.MFOX_LIB);
  if (compilerExe && path.isAbsolute(compilerExe)) libs.push(path.join(path.dirname(compilerExe), '..', 'lib'));
  const exists = (dir, mod) => { try { return fs.statSync(path.join(dir, ...mod.split('.')) + '.mfox').isFile(); } catch { return false; } };
  const resolved = dir => imports.filter(m => exists(dir, m) || libs.some(l => exists(l, m))).length;
  let best = startDir, score = -1;
  for (let d = startDir; ; ) {
    const s = resolved(d);
    if (s === imports.length) { best = d; break; }
    if (s > score) { score = s; best = d; }
    const parent = path.dirname(d);
    if (parent === d || (limit && path.relative(limit, d) === '') || (limit && path.relative(limit, d).startsWith('..'))) break;
    d = parent;
  }
  return path.resolve(best) === path.resolve(startDir) ? null : best;
}

function cleanUp() {
  if (tempDir) { try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {} tempDir = null; }
}

module.exports = { parseText, parseJson, errorsText, place, toUtf16, findCompiler, check, cleanUp,
  supportsRoot, supportsJson, supportsFmt, format, forgetHelps, chooseRoot };
