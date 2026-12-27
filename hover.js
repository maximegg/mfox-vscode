// mfox hovers, in the format of the Python (Pylance) and C/C++ extensions:
//
//   ```mfox
//   (method) def take_hit(self: Player, damage: int) -> bool
//   ```
//   ---
//   Documentation comment (the "//" lines just above the declaration).
//
// Does not depend on VS Code (testable with Node). Returns { md, start, end } or null.
'use strict';
const { analyze, mask } = require('./checks');

// ---------- Formatting ----------
const signature = s => '```mfox\n' + s + '\n```';
const withDoc = (sig, doc) => signature(sig) + (doc ? '\n\n---\n\n' + doc : '');
// A link that opens a page of the documentation (the mfox.openDoc command runs `mfox doc <page>`).
const docLink = page => `[mfox doc ${page}](command:mfox.openDoc?${encodeURIComponent(JSON.stringify([page]))})`;

// ---------- Words of the language (short, like the built-in help of Python) ----------
const WORDS = {
  def: ['keyword', 'Declares a function or a method. Without `->`, it returns `Null`. `def(x) => expr` and `def(x) { … }` are lambdas.', 'functions'],
  class: ['keyword', 'Declares a class. The parent goes between parentheses: `class Dog(Animal)`.', 'classes'],
  enum: ['keyword', 'Declares an enumeration.', 'enums'],
  type: ['keyword', 'Declares a type alias.', 'ref-types'],
  const: ['keyword', 'Declares a constant.', 'basics'],
  static: ['keyword', 'Makes a declaration private to its file.', 'modules'],
  extern: ['keyword', 'Declares a C function, without a body.', 'ref-ffi'],
  self: ['keyword', 'The object the method is called on.', 'classes'],
  super: ['keyword', 'Reaches the methods of the parent class.', 'classes'],
  readonly: ['keyword', 'A read-only view: `readonly T[]`, `readonly {K: V}`, or `readonly self` in a method that changes nothing.', 'collections'],
  import: ['keyword', 'Imports a module.', 'modules'],
  from: ['keyword', 'Imports given names of a module: `from io import print;`', 'modules'],
  as: ['keyword', 'Renames an imported module, or a C function (`extern def getenv as c_getenv`).', 'modules'],
  if: ['keyword', 'Runs a block if the condition is true.', 'control-flow'],
  else: ['keyword', 'Other branch of an `if`.', 'control-flow'],
  while: ['keyword', 'Repeats a block while the condition is true.', 'control-flow'],
  for: ['keyword', 'Loop `for (init; condition; step)`, or iteration `for (x in t)`.', 'control-flow'],
  in: ['keyword', 'Iteration: `for (x in t)`, `for (k, x in t)`, `for (k, v in d)`.', 'control-flow'],
  return: ['keyword', 'Leaves the function, returning a value.', 'functions'],
  break: ['keyword', 'Leaves the closest loop.', 'control-flow'],
  continue: ['keyword', 'Goes to the next round of the loop.', 'control-flow'],
  match: ['keyword', 'Chooses a branch by value or by class: `match (x) { is A => …; 1, 2 => …; else => … }`. Without `else`, every case is required.', 'enums'],
  interface: ['keyword', 'Declares an interface: methods to provide, possibly with a default body. A class implements it by naming it: `class Mage(Player, Printable)`.', 'interfaces'],
  Self: ['type', 'In an interface: the type that implements it.', 'interfaces'],
  Equatable: ['interface', 'Standard interface: `__eq__(self, other: Self) -> bool`, used by `==` and `!=`.', 'interfaces'],
  Hashable: ['interface', 'Standard interface (extends `Equatable`): `__hash__(self) -> int`, to be a dictionary key. Contract: `a == b` implies the same hash.', 'interfaces'],
  StrBuilder: ['class', 'Builds a string piece by piece: `b.add(x)`, `b.add_line(x)`, `b.len`, `b.clear()`, then `str(b)`. It is `Printable`: pass it as it is. `StrBuilder.with_capacity(n)` reserves the room.', 'std-str'],
  Printable: ['interface', 'Standard interface: `__str__(self) -> str`, used by `str(x)`.', 'interfaces'],
  Comparable: ['interface', 'Standard interface (extends `Equatable`): `__cmp__(self, other: Self) -> int`, for `<` and `t.sort()`.', 'interfaces'],
  Iterable: ['interface', 'Standard interface: `__iter__(self) -> Iterator[T]`, for `for (x in obj)`.', 'interfaces'],
  Iterator: ['interface', 'Standard interface: `__next__(self) -> T?`, `null` at the end.', 'interfaces'],
  Sendable: ['interface', 'A value that can be copied to another thread.', 'threads'],
  sealed: ['keyword', 'Sealed class: its direct subclasses are all in this module, and a `match` can cover them all without `else`.', 'classes'],
  try: ['keyword', 'Passes the error of a `T!` up to the caller, otherwise gives the value.', 'errors'],
  catch: ['keyword', 'Fallback value if the expression returns an error.', 'errors'],
  is: ['keyword', 'Tests the real type of a value (with a smart cast).', 'ref-operators'],
  true: ['constant', 'true: bool', null],
  false: ['constant', 'false: bool', null],
  null: ['constant', 'null: Null', null],
  int: ['type', 'Signed 64-bit integer.', 'basics'],
  float: ['type', '64-bit floating-point number.', 'basics'],
  bool: ['type', 'Boolean: `true` or `false`.', 'basics'],
  char: ['type', 'Unicode character.', 'basics'],
  byte: ['type', 'Unsigned byte (0 to 255).', 'basics'],
  i32: ['type', 'Signed 32-bit integer (-2147483648 to 2147483647), for C or compact data. No hidden conversion: `i32(n)`, `int(x)`; an overflow panics.', 'ref-types'],
  u32: ['type', 'Unsigned 32-bit integer (0 to 4294967295), for C or compact data. No hidden conversion: `u32(n)`, `int(x)`; an overflow panics.', 'ref-types'],
  f32: ['type', '32-bit floating-point number, for C or compact data. No hidden conversion: `f32(x)`, `float(y)`.', 'ref-types'],
  str: ['type', 'Immutable UTF-8 string.', 'strings'],
  Null: ['type', 'Type whose only value is `null`.', 'null'],
  Error: ['class', 'Base class of errors.\n\n```mfox\nmessage: str\n```', 'errors'],
  ptr: ['type', 'Opaque C pointer.', 'ref-ffi'],
  cstr: ['type', 'C string (`char*`), for `extern` only.', 'ref-ffi'],
  panic: ['function', 'Stops the program (exit code 101).', 'errors'],
};
const SIGNATURES = {   // signature shown instead of the bare name
  Error: 'class Error',
  panic: 'def panic(message: str)',
};
for (const t of ['i8', 'i16', 'i64', 'u8', 'u16', 'u64', 'usize', 'f64'])
  WORDS[t] = ['type', 'C type, for `extern` only.', 'ref-ffi'];

const SPECIALS = {
  __init__: 'Constructor, called by `Name(…)`.',
  __str__: 'Used by `str(x)`. The class must implement `Printable`.',
  __eq__: 'Used by `==` and `!=`. The class must implement `Equatable`.',
  __hash__: 'To be a dictionary key. The class must implement `Hashable`.',
  __cmp__: 'For `<`, `<=`, `>`, `>=` and `t.sort()`. The class must implement `Comparable`.',
  __iter__: 'Used by `for (x in obj)`. The class must implement `Iterable[T]`.',
  __next__: 'The next value, `null` at the end. The class must implement `Iterator[T]`.',
  __call__: 'Makes the object callable.',
};
for (const m of ['__add__', '__sub__', '__mul__', '__div__', '__mod__']) SPECIALS[m] = 'Overloads the matching operator.';

const OPERATORS = [
  [':=', 'Declaration with an inferred type.', 'basics'],
  ['->', 'Return type.', 'functions'],
  ['=>', 'Branch of a `match`, or body of a lambda `def(x) => expr`.', 'functions'],
  ['::', 'Reserved.', 'ref-lexical'],
  ['<<', 'Bit shift to the left.', 'ref-operators'],
  ['>>', 'Bit shift to the right.', 'ref-operators'],
  ['++', 'Does not exist in mfox: `i += 1`.', 'basics'],
  ['--', 'Does not exist in mfox: `i -= 1`.', 'basics'],
];

// ---------- Text helpers ----------
function commentAbove(raw, i) {
  const res = [];
  for (let k = i - 1; k >= 0; k--) {
    const m = /^\s*\/\/\s?(.*)$/.exec(raw[k]);
    if (!m) break;
    res.unshift(m[1]);
  }
  return res.join('  \n');   // Markdown line break
}
// A comment "//" is erased from its "/"; in a string, the quotes stay visible.
function commentStart(rawLine, maskedLine) {
  for (let j = rawLine.indexOf('//'); j >= 0; j = rawLine.indexOf('//', j + 1)) {
    const before = maskedLine.slice(0, j);
    if (maskedLine[j] === ' ' && ((before.match(/"/g) || []).length % 2 === 0)) return j;
  }
  return -1;
}
function withoutComment(lr, lm) { const j = commentStart(lr, lm); return j >= 0 ? lr.slice(0, j) : lr; }
// Documentation = the "//" comments just above (like doc comments in C).
const docOf = (raw, maskedLines, i) => commentAbove(raw, i);

// Declaration line without its body, without ";" or comment.
function header(lr, lm) {
  let t = withoutComment(lr, lm);
  const a = lm.indexOf('{');
  if (a >= 0 && /^\s*(?:static\s+|extern\s+|sealed\s+|open\s+)*(?:def|class|enum|interface)\b/.test(lm)) t = t.slice(0, a);
  return t.trim().replace(/;\s*$/, '').trim();
}

function allSymbols(list, parent = null, res = []) {
  for (const s of list) { res.push({ ...s, parent }); allSymbols(s.children, s, res); }
  return res;
}

// Parameters of a function header: "self" gets the type of its class (like Pylance).
function functionSignature(lr, lm, cls) {
  let t = header(lr, lm).replace(/^extern\s+/, 'extern ');
  if (cls) t = t.replace(/\(\s*(readonly\s+)?self\s*(?=[,)])/, `(${'$1'}self: ${cls}`);
  if (!/->/.test(t) && !/^extern\b/.test(t)) t += ' -> Null';
  return t;
}
function returnType(lm) {
  const m = /->\s*([^{;]+)/.exec(lm);
  return m ? m[1].trim() : 'Null';
}

// Splits "a, b" at the top-level commas
function split(txt) {
  const parts = []; let n = 0, cur = '';
  for (const c of txt) {
    if ('([{'.includes(c)) n++;
    if (')]}'.includes(c)) n--;
    if (c === ',' && n === 0) { parts.push(cur); cur = ''; } else cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map(x => x.trim());
}

// Parameters of a lambda "def(…)" starting at index i of the line: { params: [[name, type]], end }
function lambdaParams(t, i) {
  let n = 0, j = t.indexOf('(', i);
  for (let k = j; k < t.length; k++) {
    if (t[k] === '(') n++;
    else if (t[k] === ')' && --n === 0) {
      const params = split(t.slice(j + 1, k)).map(p => { const m = /^(\w+)\s*(?::\s*(.+))?$/.exec(p); return m ? [m[1], m[2] || null] : null; }).filter(Boolean);
      return { params, end: k + 1 };
    }
  }
  return null;
}

// Fields of a tuple type "(q: int, r: int)": [[name, type], …], or null
function tupleFields(t) {
  if (!t) return null;
  const m = /^\((.*)\)$/.exec(t.trim());
  if (!m) return null;
  const parts = []; let n = 0, cur = '';
  for (const c of m[1]) {
    if ('([{'.includes(c)) n++;
    if (')]}'.includes(c)) n--;
    if (c === ',' && n === 0) { parts.push(cur); cur = ''; } else cur += c;
  }
  parts.push(cur);
  const fields = parts.map(x => /^\s*(\w+)\s*:\s*(.+?)\s*$/.exec(x));
  return fields.every(Boolean) ? fields.map(x => [x[1], x[2]]) : null;
}

// ---------- Simple inference of the type of an expression (for "x := …") ----------
function typeOf(expr, all, maskedLines) {
  let e = expr.trim();
  if (!e) return null;
  let m;
  if ((m = /^try\s+(.*)$/.exec(e))) { const t = typeOf(m[1], all, maskedLines); return t && t.replace(/!$/, ''); }
  if ((m = /^(.*?)\s*\?\?\s*(.*)$/.exec(e))) {   // x ?? default
    const g = typeOf(m[1], all, maskedLines), d = typeOf(m[2], all, maskedLines);
    if (d && !/\?$/.test(d)) return d;
    return g ? g.replace(/\?$/, '') + (d && /\?$/.test(d) ? '?' : '') : d;
  }
  if ((m = /^(.*?)\s+catch\s+(.*)$/.exec(e))) { const t = typeOf(m[1], all, maskedLines); return t && t.replace(/!$/, ''); }
  if (/^-?\d[\d_]*$/.test(e) || /^0[xX][\da-fA-F_]+$/.test(e)) return 'int';
  if (/^-?\d[\d_]*(\.\d[\d_]*)?([eE][+-]?\d+)?$/.test(e)) return 'float';
  if (/^f?"/.test(e)) return 'str';
  if (/^'/.test(e)) return 'char';
  if (/^(true|false)$/.test(e) || /^!/.test(e)) return 'bool';
  if (/^\[.*\]\s*\*/.test(e) || /^\[/.test(e)) {
    const first = /^\[\s*([^,\]]+)/.exec(e);
    const t = first && typeOf(first[1], all, maskedLines);
    return t && t !== 'Null' ? `${t}[]` : null;
  }
  if ((m = /^\{\s*([^:,}]+):\s*([^,}]+)/.exec(e))) {
    const k = typeOf(m[1], all, maskedLines), v = typeOf(m[2], all, maskedLines);
    return k && v ? `{${k}: ${v}}` : null;
  }
  if ((m = /^(int|float|str|bool|char|byte|i32|u32|f32)\s*\(/.exec(e))) return m[1];
  if (/^StrBuilder\s*(\(|\.\s*with_capacity\s*\()/.test(e)) return 'StrBuilder';
  if ((m = /^(\w+)\s*\.\s*(\w+)$/.exec(e))) {
    if (all.some(s => s.kind === 'enum' && s.name === m[1])) return m[1];
  }
  if ((m = /^(\w+)\s*\(.*\)$/.exec(e))) {
    const s = all.find(x => x.name === m[1] && ['class', 'function'].includes(x.kind));
    if (s) return s.kind === 'class' ? s.name : returnType(maskedLines[s.line]);
  }
  if (/^def\s*\(/.test(e)) {
    const pl = lambdaParams(e, 0);
    if (pl) {
      const rest = e.slice(pl.end);
      const types = pl.params.map(p => p[1] || '…').join(', ');
      let ret = '…', q;
      if ((q = /^\s*->\s*([^{]+?)\s*\{/.exec(rest))) ret = q[1];
      else if (/^\s*\{/.test(rest)) ret = pl.params.every(p => p[1]) ? 'Null' : '…';
      return `(${types}) -> ${ret}`;
    }
  }
  if ((m = /^self\s*\.\s*(\w+)$/.exec(e))) {
    const s = all.find(x => x.name === m[1] && x.kind === 'field');
    const d = s && new RegExp(`\\b${m[1]}\\s*:\\s*([^=;]+?)\\s*(=|;|$)`).exec(maskedLines[s.line]);
    if (d) return d[1].trim();
  }
  if ((m = /^(\w+)$/.exec(e))) {
    const s = all.find(x => x.name === m[1] && ['constant', 'variable'].includes(x.kind));
    const d = s && /:\s*([^=;]+?)\s*(=|;|$)/.exec(maskedLines[s.line].replace(/^\s*(static|const)\s+/g, '').replace(/^\s*\w+/, ''));
    if (d) return d[1].trim();
  }
  if (/^\(?\s*-?\d/.test(e) && !/[."']/.test(e)) return 'int';   // arithmetic on integers
  return null;
}

// ---------- Hover ----------
function hover(text, line, col) {
  const raw = text.split('\n');
  const maskedLines = mask(text).split('\n');
  const lm = maskedLines[line] ?? '';
  const lr = raw[line] ?? '';
  if (col >= lm.length || (lm[col] === ' ' && lr[col] !== ' ')) return null;  // comment or string

  // Operators
  for (const [op, doc, page] of OPERATORS)
    for (let d = 0; d < op.length; d++)
      if (lm.substr(col - d, op.length) === op)
        return { md: withDoc(`(operator) ${op}`, `${doc}\n\n${docLink(page)}`), start: col - d, end: col - d + op.length };

  // Type suffixes (a "!" right after a name, "]" or "?" is a suffix: the logical "not" is a prefix)
  if ((lm[col] === '?' || lm[col] === '!') && /[A-Za-z0-9_\]?]/.test(lm[col - 1] || '') && lm[col + 1] !== '=') {
    const md = lm[col] === '?'
      ? withDoc('(type) T?', 'A `T` or `null`.\n\n' + docLink('null'))
      : withDoc('(type) T!', 'A `T` or an `Error`.\n\n' + docLink('errors'));
    return { md, start: col, end: col + 1 };
  }

  // Word under the cursor
  let a = col, b = col;
  while (a > 0 && /\w/.test(lm[a - 1])) a--;
  while (b < lm.length && /\w/.test(lm[b])) b++;
  if (a === b) return null;
  const word = lm.slice(a, b);
  if (/^\d/.test(word)) return null;
  const before = lm.slice(0, a);
  const afterDot = /\.\s*$/.test(before);
  const range = { start: a, end: b };

  const { symbols } = analyze(text);
  const all = allSymbols(symbols);
  const currentClass = all.filter(s => s.kind === 'class' && s.line <= line && s.end >= line).pop();

  if (SPECIALS[word] && !all.some(s => s.name === word)) {
    return { md: withDoc(`(method) ${word}`, `${SPECIALS[word]}\n\n${docLink('classes')}`), ...range };
  }
  // Contextual keywords: type, from, as… are keywords only in their place.
  const isImport = /^\s*(?:static\s+)?(?:import\b|from\s+[A-Za-z_][\w.]*\s+import\b)/.test(lm);
  const isExternAs = /^\s*(?:static\s+)?extern\s+def\s+\w+\s+as\b/.test(lm);
  const contextualOutOfPlace =
    (word === 'type' && !/^\s*(?:static\s+)?type\s+\w+\s*=/.test(lm)) ||
    (word === 'sealed' && !/\bsealed\s+class\b/.test(lm)) ||
    (word === 'interface' && !/^\s*(?:static\s+)?interface\s+\w/.test(lm)) ||
    (word === 'in' && !/\bfor\s*\(\s*\w+(?:\s*,\s*\w+)?\s+in\b/.test(lm)) ||
    (word === 'from' && !isImport) || (word === 'as' && !isImport && !isExternAs);
  if (!afterDot && WORDS[word] && !contextualOutOfPlace) {
    const [kind, doc, page] = WORDS[word];
    if (kind === 'constant') return { md: signature(`(constant) ${doc}`), ...range };
    if (word === 'self' && currentClass) return { md: signature(`(parameter) self: ${currentClass.name}`), ...range };
    return { md: withDoc(`(${kind}) ${SIGNATURES[word] || word}`, doc + (page ? `\n\n${docLink(page)}` : '')), ...range };
  }

  // Enumeration member: Kind.Value, or inside the declaration of the enumeration
  const member = (en) => {
    let n = -1;
    for (let k = en.line; k <= en.end; k++) {
      const body = maskedLines[k].replace(/^.*\{/, '').replace(/\}.*$/, '');
      for (const v of body.split(',')) {
        const r = /^\s*(\w+)\s*(?:=\s*(-?\w+))?\s*$/.exec(v);
        if (!r) continue;
        n = r[2] !== undefined ? Number(r[2].replace(/_/g, '')) : n + 1;
        if (r[1] === word) return { md: withDoc(`(member) ${en.name}.${word} = ${n}`, docOf(raw, maskedLines, k)), ...range };
      }
    }
    return null;
  };
  const qual = /(\w+)\s*\.\s*$/.exec(before);
  const enQual = qual && all.find(s => s.kind === 'enum' && s.name === qual[1]);
  if (enQual) { const r = member(enQual); if (r) return r; }
  const enHere = all.find(s => s.kind === 'enum' && s.line < line && s.end >= line);
  if (enHere && !afterDot) { const r = member(enHere); if (r) return r; }

  if (afterDot && word === 'message' && !all.some(s => s.name === 'message'))
    return { md: withDoc('(field) message: str', 'Text of the error (field of `Error`).'), ...range };

  // Parameter or local variable (in the current function only if "inFunction")
  function local(inFunction) {
    const fn = all.filter(s => ['function', 'method', 'static'].includes(s.kind) && s.line <= line && s.end >= line)
      .sort((x, y) => y.line - x.line)[0];
    if (inFunction && !fn) return null;
    const first = fn ? fn.line : 0;
    for (let k = line; k >= first; k--) {
      const t = maskedLines[k];
      let m;
      if (k === first && fn && (m = new RegExp(`[(,]\\s*(${word})\\s*:\\s*([^,)]+)`).exec(t)))
        return { md: signature(`(parameter) ${word}: ${m[2].trim()}`), ...range };
      // Parameter of a lambda: def(x: int) …
      for (const lm2 of t.matchAll(/\bdef\s*\(/g)) {
        const pl = lambdaParams(t, lm2.index);
        const p = pl && pl.params.find(x => x[0] === word);
        if (p) return { md: signature(`(parameter) ${word}${p[1] ? ': ' + p[1] : ''}`), ...range };
      }
      // Tuple destructuring: a, b := f();
      const dz = /^\s*(\w+(?:\s*,\s*\w+)+)\s*:=\s*([^;]+)/.exec(t);
      if (dz) {
        const names = dz[1].split(/\s*,\s*/);
        const i = names.indexOf(word);
        if (i >= 0) {
          const fields = tupleFields(typeOf(dz[2], all, maskedLines));
          const type = fields && fields[i] ? fields[i][1] : null;
          return { md: withDoc(`(variable) ${word}${type ? ': ' + type : ''}`, docOf(raw, maskedLines, k)), ...range };
        }
      }
      // Variables of an iteration loop
      const p = /\bfor\s*\(\s*(\w+)(?:\s*,\s*(\w+))?\s+in\s+(.*?)\s*\)\s*(?:\{|$)/.exec(t);
      if (p && (p[1] === word || p[2] === word)) {
        const coll = p[3].trim();
        let tc = /\.\s*bytes\s*\(\s*\)$/.test(coll) ? 'byte[]' : /\.\s*chars\s*\(\s*\)$/.test(coll) ? 'char[]' : typeOf(coll, all, maskedLines);
        // range: for (k in 0..n) / for (c in 'a'..='z')
        if (/\.\.=?/.test(coll)) tc = /^\s*'/.test(coll) ? 'char[]' : 'int[]';
        if (!tc && /^\w+$/.test(coll)) {
          // local collection or parameter: look for its declaration above
          for (let j = k; j >= first && !tc; j--) {
            const q = new RegExp(`(?:^|[;(,]\\s*)\\s*${coll}\\s*(:=|:(?!=))\\s*([^;,)]*)`).exec(maskedLines[j]);
            if (q) tc = q[1] === ':' ? q[2].replace(/\s*=.*$/, '').trim() : typeOf(q[2].replace(/\s*;.*$/, ''), all, maskedLines);
          }
        }
        let type = null, d;
        if (tc && /\[\]$/.test(tc)) type = p[2] && p[1] === word ? 'int' : tc.slice(0, -2);
        else if (tc && (d = /^\{\s*([^:]+?)\s*:\s*(.+?)\s*\}$/.exec(tc))) type = p[2] && p[2] === word ? d[2] : d[1];
        return { md: withDoc(`(variable) ${word}${type ? ': ' + type : ''}`, ''), ...range };
      }
      if ((m = new RegExp(`(?:^|[;(]\\s*)\\s*(?:const\\s+)?${word}\\s*(:=|:(?!=))\\s*([^;]*)`).exec(t))) {
        const rest = withoutComment(raw[k], t).slice(m.index + m[0].length - m[2].length).replace(/;.*$/, '').trim();
        let type;
        // Declaration in a condition: if (e := x) / while (e := x); e is a T, not a T?
        const inCondition = m[1] === ':=' && new RegExp(`\\b(?:if|while)\\s*\\(\\s*${word}\\s*:=`).test(t);
        if (m[1] === ':') type = rest.replace(/\s*=.*$/, '').trim();
        else if (inCondition) {
          let n = 0, end = rest.length;
          for (let i = 0; i < rest.length; i++) {
            if (rest[i] === '(') n++;
            else if (rest[i] === ')' && n-- === 0) { end = i; break; }
          }
          type = typeOf(rest.slice(0, end), all, maskedLines);
          type = type && type.replace(/\?$/, '');
        }
        else type = typeOf(rest, all, maskedLines);
        return { md: withDoc(`(variable) ${word}${type ? ': ' + type : ''}`, docOf(raw, maskedLines, k)), ...range };
      }
    }
    return null;
  }

  if (!afterDot) { const r = local(true); if (r) return r; }

  // Declarations of the file (after a dot: only fields and methods)
  let candidates = all.filter(s => s.name === word && (!afterDot || ['field', 'method', 'static'].includes(s.kind)));
  // Same name in several classes: the one we are in first (self.x, __init__…)
  if (candidates.length > 1 && currentClass && (!afterDot || /\bself\s*\.\s*$/.test(before))) {
    const here = candidates.filter(s => s.parent && s.parent.line === currentClass.line);
    if (here.length) candidates = here;
  }
  if (candidates.length) {
    const blocks = candidates.slice(0, 3).map(s => {
      const lrS = raw[s.line], lmS = maskedLines[s.line];
      const doc = docOf(raw, maskedLines, s.line);
      const cls = s.parent && ['class', 'interface'].includes(s.parent.kind) ? s.parent.name : null;
      const vis = s.name.startsWith('__') && !/__$/.test(s.name) ? ' private' : (s.name.startsWith('_') && !/__$/.test(s.name) ? ' protected' : '');
      let sig;
      switch (s.kind) {
        case 'function': sig = `(function) ${functionSignature(lrS, lmS, null)}`; break;
        case 'method': sig = `(${vis ? vis.trim() + ' ' : ''}method) ${functionSignature(lrS, lmS, cls)}`; break;
        case 'static': sig = `(static method) ${functionSignature(lrS, lmS, cls)}`; break;
        case 'field': {
          const t = /:\s*([^=;]+)/.exec(withoutComment(lrS, lmS));
          sig = `(${vis ? vis.trim() + ' ' : ''}field) ${cls ? cls + '.' : ''}${s.name}: ${t ? t[1].trim() : '?'}`; break;
        }
        case 'constant': sig = `(constant) ${header(lrS, lmS).replace(/^(static\s+)?const\s+/, '$1')}`; break;
        case 'variable': {
          const e = header(lrS, lmS);
          const m = /^(static\s+)?(\w+)\s*:\s*([^=]+)/.exec(e);
          const m2 = /^(static\s+)?(\w+)\s*:=\s*(.*)$/.exec(e);
          const t = m ? m[3].trim() : (m2 ? typeOf(m2[3], all, maskedLines) : null);
          sig = `(variable) ${(m || m2) && (m || m2)[1] ? 'static ' : ''}${s.name}${t ? ': ' + t : ''}`; break;
        }
        case 'class': sig = `(class) ${header(lrS, lmS)}`; break;
        case 'enum': sig = `(enumeration) ${header(lrS, lmS)}`; break;
        case 'interface': sig = `(interface) ${header(lrS, lmS)}`; break;
        case 'alias': sig = `(type alias) ${header(lrS, lmS)}`; break;
        default: sig = header(lrS, lmS);
      }
      return withDoc(sig, doc);
    });
    return { md: blocks.join('\n\n---\n\n'), ...range };
  }
  if (afterDot) return null;

  return local(false);
}

module.exports = { hover, typeOf, docLink };
