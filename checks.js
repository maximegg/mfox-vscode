// Light analysis of an mfox file, without depending on VS Code (testable with Node).
// This is NOT a parser: simple line-by-line rules. The compiler stays the reference.
'use strict';

// Replaces the contents of comments, strings and characters with spaces,
// keeping every position (lines and columns) exactly.
function mask(text) {
  const s = text.split('');
  let i = 0;
  const n = s.length;
  const blank = (a, b) => { for (let k = a; k < b; k++) if (s[k] !== '\n') s[k] = ' '; };
  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (c === '/' && d === '/') {
      let j = text.indexOf('\n', i); if (j < 0) j = n;
      blank(i, j); i = j;
    } else if (c === '/' && d === '*') {
      let j = text.indexOf('*/', i + 2); j = j < 0 ? n : j + 2;
      blank(i, j); i = j;
    } else if (c === 'f' && text.startsWith('"""', i + 1) && !/\w/.test(text[i - 1] || '')) {
      i = triple(i + 1, true);
    } else if (text.startsWith('"""', i)) {
      i = triple(i, false);
    } else if (c === 'f' && d === '"' && !/\w/.test(text[i - 1] || '')) {
      i = fstring(i + 1);
    } else if (c === '"' || c === "'") {
      i = plain(i);
    } else i++;
  }
  return s.join('');

  // Ordinary string or character starting at i: contents masked, returns the index after its end.
  function plain(i) {
    const c = text[i];
    let j = i + 1;
    while (j < n && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
    if (j < n && text[j] === c) j++;
    blank(i + 1, Math.max(i + 1, j - 1));
    return j;
  }
  // f"…" starting at the quote at i: the text is masked, the expressions between braces stay
  // visible (except their strings and the format after ":").
  function fstring(i) {
    let j = i + 1;
    while (j < n && text[j] !== '"' && text[j] !== '\n') {
      if (text[j] === '\\') {
        // \u{…}: its braces belong to the escape (they do not open an expression)
        let k = j + 2;
        if (text[j + 1] === 'u' && text[k] === '{') { while (k < n && text[k] !== '}' && text[k] !== '"' && text[k] !== '\n') k++; if (text[k] === '}') k++; }
        blank(j, k); j = k;
      }
      else if ((text[j] === '{' && text[j + 1] === '{') || (text[j] === '}' && text[j + 1] === '}')) { blank(j, j + 2); j += 2; }
      else if (text[j] === '{') j = expression(j + 1);
      else { blank(j, j + 1); j++; }
    }
    return j < n && text[j] === '"' ? j + 1 : j;
  }
  // """…""" and f"""…""" starting at the quotes at i: the text goes up to a line that holds only
  // blanks then """. In an f""", the expressions between braces stay visible; an expression does
  // not go past its line.
  function triple(i, f) {
    let j = i + 3;
    while (j < n) {
      if (text[j] === '\n') {
        const m = /^[ \t]*"""/.exec(text.slice(j + 1, j + 1 + 400));
        if (m) return j + 1 + m[0].length;
        j++;
      } else if (text[j] === '\\') {
        let k = j + 2;
        if (text[j + 1] === 'u' && text[k] === '{') { while (k < n && text[k] !== '}' && text[k] !== '\n') k++; if (text[k] === '}') k++; }
        if (text[j + 1] === '\n') k = j + 1;          // \ at the end of a line: keep the line break
        blank(j, k); j = k;
      } else if (f && ((text[j] === '{' && text[j + 1] === '{') || (text[j] === '}' && text[j + 1] === '}'))) { blank(j, j + 2); j += 2; }
      else if (f && text[j] === '{') j = expression(j + 1);
      else { blank(j, j + 1); j++; }
    }
    return j;
  }
  // Expression of an f"…" from i, up to the "}" at depth 0 (returns the index after it).
  function expression(i) {
    let j = i, depth = 0;
    while (j < n && text[j] !== '\n') {
      const e = text[j];
      if (e === 'f' && text[j + 1] === '"' && !/\w/.test(text[j - 1] || '')) j = fstring(j + 1);
      else if (e === '"' || e === "'") j = plain(j);
      else if (e === '(' || e === '[' || e === '{') { depth++; j++; }
      else if (e === ')' || e === ']' || (e === '}' && depth > 0)) { depth--; j++; }
      else if (e === '}') return j + 1;
      else if (e === ':' && depth === 0 && text[j + 1] !== '=') {
        let k = j + 1; while (k < n && text[k] !== '}' && text[k] !== '"' && text[k] !== '\n') k++;
        blank(j, k); j = k;
      } else j++;
    }
    return j;
  }
}

// Indentation width: a tab counts as 4 columns.
function indentation(line) {
  let w = 0;
  for (const c of line) { if (c === ' ') w++; else if (c === '\t') w += 4; else break; }
  return w;
}

const ID = '[A-Za-z_][A-Za-z0-9_]*';

// The special methods of mfox (__x__ names are reserved to the language)
const SPECIAL_METHODS = ['__init__', '__str__', '__eq__', '__hash__', '__cmp__', '__iter__', '__next__',
  '__add__', '__sub__', '__mul__', '__div__', '__mod__', '__call__'];

function analyze(text) {
  const lines = mask(text).split('\n');
  const symbols = [];        // { name, kind, line, col, end, children }
  const diagnostics = [];    // { line, col, length, message, severity: 'warning' | 'info' }
  const stack = [];          // open blocks: { symbol|null, isClass: bool }
  const diag = (line, col, length, message, severity = 'warning') =>
    diagnostics.push({ line, col, length: Math.max(1, length), message, severity });

  const inClass = () => stack.length > 0 && stack[stack.length - 1].isClass;
  const depth = () => stack.length;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const t = l.trim();
    const col0 = l.length - l.trimStart().length;
    let m;

    // ---- Symbols (outline of the file) ----
    let found = null, isClass = false;
    if ((m = new RegExp(`^(?:static\\s+)?(?:sealed\\s+)?class\\s+(${ID})`).exec(t))) {
      found = { name: m[1], kind: 'class' }; isClass = true;
    } else if ((m = new RegExp(`^(?:static\\s+)?interface\\s+(${ID})`).exec(t))) {
      found = { name: m[1], kind: 'interface' }; isClass = true;
    } else if ((m = new RegExp(`^(?:static\\s+)?(?:open\\s+)?enum\\s+(${ID})`).exec(t))) {
      found = { name: m[1], kind: 'enum' };
    } else if ((m = new RegExp(`^(?:static\\s+|extern\\s+)*def\\s+(${ID})(?:\\s+as\\s+(${ID}))?`).exec(t))) {
      found = { name: m[2] || m[1], kind: inClass() ? (/\(\s*(?:readonly\s+)?self\b/.test(t) ? 'method' : 'static') : 'function' };
    } else if ((m = new RegExp(`^(?:static\\s+)?type\\s+(${ID})\\s*=`).exec(t))) {
      found = { name: m[1], kind: 'alias' };
    } else if (inClass() && (m = new RegExp(`^(${ID})\\s*:(?!=)`).exec(t))) {
      found = { name: m[1], kind: 'field' };
    } else if (depth() === 0 && (m = new RegExp(`^(?:static\\s+|const\\s+)*(${ID})\\s*(?::(?!=)|:=)`).exec(t))) {
      found = { name: m[1], kind: /^\s*(?:static\s+)?const\b/.test(t) ? 'constant' : 'variable' };
    }
    if (found) {
      found.line = i; found.col = l.indexOf(found.name, col0); found.end = i; found.children = [];
      const parent = [...stack].reverse().find(b => b.symbol);
      (parent ? parent.symbol.children : symbols).push(found);
    }

    // ---- Checks ----
    // (Only what the compiler does not check: everything else comes from `mfox check`.)
    // _ and __ only in a class
    if (depth() === 0 && (m = /^(?:static\s+|const\s+)*(?:def\s+)?(_[A-Za-z0-9_]*)\s*(?:\(|:)/.exec(t)) && !/^__\w+__$/.test(m[1]))
      diag(i, l.indexOf(m[1]), m[1].length, '"_" and "__" are reserved for class members. At file level, use "static" to make a name private.');
    // an invented __x__
    if ((m = /\bdef\s+(__\w+__)/.exec(t)) && !SPECIAL_METHODS.includes(m[1]))
      diag(i, l.indexOf(m[1]), m[1].length, `"${m[1]}" is not a special method of mfox: __x__ names are reserved to the language.`, 'info');

    // ---- Braces (for the blocks and the end of the symbols) ----
    let pending = found;
    for (const c of l) {
      if (c === '{') { stack.push({ symbol: pending, isClass: pending ? isClass : false }); pending = null; isClass = false; }
      else if (c === '}') { const b = stack.pop(); if (b && b.symbol) b.symbol.end = i; }
    }
  }
  return { symbols, diagnostics };
}

module.exports = { analyze, mask, indentation, SPECIAL_METHODS };
