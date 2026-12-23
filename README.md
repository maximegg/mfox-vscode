# mfox for Visual Studio Code

Support for the [mfox](https://github.com/maximegg/mfox) programming language (`.mfox` files).

## Features

- **Errors of the real compiler as you type.** The extension runs `mfox check` and underlines its errors and warnings, with their notes. The status bar shows the result; click it to open the log.
- **Hovers**, in the style of Pylance: the signature and kind of a name (`(method) def take_hit(self: Player, damage: int) -> bool`, `(variable) r: Player?!`, `(member) TokenKind.Plus = 2`), then the `//` comments just above its declaration. Keywords, types and operators get one line and a link to their page of the documentation.
- **Possible errors of a function**: hover over a call to see what it can fail with (`⚠️ Can fail: io.FileError, ParseError`), or `✅ Cannot fail`.
- **Outline** (`Ctrl+Shift+O`): classes, methods, fields, functions, enumerations, type aliases.
- **Syntax highlighting**, including inside `f"…"` strings, multiline `"""…"""` strings and `\u{…}` escapes.
- **Snippets**: `def`, `defr`, `defe`, `meth`, `class`, `classh`, `error`, `enum`, `if`, `ife`, `ifn`, `ife!`, `while`, `for`, `forin`, `match`, `lambda`, `main`, `extern`, `type`.
- **The documentation**: the command *mfox: Open the documentation* runs `mfox doc`, in English or in French.
- **Copilot knows mfox**: a summary of the language is added to Copilot Chat whenever a `.mfox` file is involved, and the complete documentation is available to it as a skill, so it does not write Python by mistake.

## Requirements

mfox itself must be installed: see [its README](https://github.com/maximegg/mfox#install). The extension looks for `mfox` in the `PATH`; otherwise, set `mfox.compiler.path`.

## Settings

| Setting | Default | Role |
|---|---|---|
| `mfox.compiler.path` | `""` | path of the `mfox` executable; empty: `mfox` from the `PATH` |
| `mfox.compiler.enabled` | `true` | run `mfox check` as you type |
| `mfox.compiler.strict` | `false` | pass `--strict` (warnings become errors) |
| `mfox.compiler.delay` | `400` | delay in ms after the last keystroke |
| `mfox.checks` | `true` | the extension's own light checks |
| `mfox.hovers` | `true` | the extension's hovers |
| `mfox.doc.language` | `"en"` | language of the documentation: `en` or `fr` |

## Licence

[Apache License 2.0](LICENSE)
