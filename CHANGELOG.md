# Changelog

## [1.3.0] — 2026-12-29

For mfox 1.3.

- The mfox documentation for Copilot covers mfox 1.3: `mfox fmt`, the notices of `mfox check`, `mfox test --only` and `--jobs`, `E.values()`, `math.clamp`, `d.clear()` and the Performance page.
- **Format Document** (`Shift+Alt+F`) lays out the file with `mfox fmt -` (mfox 1.3 or later). Turn on `editor.formatOnSave` to format on each save. A file with a syntax error is left as it is, and the status bar says why.
- The **notices** of `mfox check` (naming conventions: `PascalCase`, `snake_case`, `UPPER_CASE`) are shown as hints, a discreet dotted underline. They are not counted in the status bar.

## [1.2.0] — 2026-12-27

For mfox 1.2.

- The mfox documentation for Copilot covers mfox 1.2: linking C code, tuples passed to C by value, the types `i32`, `u32` and `f32`, assigning a field of a tuple, fixed-size arrays `T[n]` and `mfox test --timeout`.
- `i32`, `u32` and `f32` are highlighted and described as ordinary types, no longer as types for `extern` only.
- README: a link to the online documentation; the package is named `mfox-<version>.vsix`.
- The extension page links to the online documentation.

## [1.1.0] — 2026-12-24

For mfox 1.1.

- The mfox documentation for Copilot covers mfox 1.1: default values and named arguments, `mfox test`, JSON conversion of objects, `c.split()` and the module `term`.
- Snippets: `test` (a test function for `mfox test`) and `classjson` (a class that implements `json.Serializable`).
- README: copyright line.

## [1.0.0] — 2026-12-23

First public release, for mfox 1.0: syntax highlighting, errors of `mfox check` as you type, hovers with the possible errors of each function, outline, snippets, the `mfox doc` command, and the mfox documentation for Copilot.
