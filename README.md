# mfox for Visual Studio Code

Support for the [mfox](https://github.com/maximegg/mfox) programming language (`.mfox` files).

Documentation of the language, in English and in French: https://maximegg.github.io/mfox/

## Features

- **Errors of the real compiler as you type.** The extension runs `mfox check` and underlines its errors and warnings, with their notes. The status bar shows the result; click it to open the log.
- **Format Document** (`Shift+Alt+F`, or on save with `editor.formatOnSave`): runs `mfox fmt -` (mfox 1.3 or later). Only the spaces, the indentation, the line breaks and the order of the names of a `from … import` change.
- **Notices** of `mfox check` (naming conventions) appear as discreet hints, never as errors.
- **Hovers**, in the style of Pylance: the signature and kind of a name (`(method) def take_hit(self: Player, damage: int) -> bool`, `(variable) r: Player?!`, `(member) TokenKind.Plus = 2`), then the `//` comments just above its declaration. Keywords, types and operators get one line and a link to their page of the documentation.
- **Possible errors of a function**: hover over a call to see what it can fail with (`⚠️ Can fail: io.FileError, ParseError`), or `✅ Cannot fail`.
- **Outline** (`Ctrl+Shift+O`): classes, methods, fields, functions, enumerations, type aliases.
- **Syntax highlighting**, including inside `f"…"` strings, multiline `"""…"""` strings and `\u{…}` escapes.
- **Snippets**: `def`, `defr`, `defe`, `meth`, `class`, `classh`, `error`, `enum`, `if`, `ife`, `ifn`, `ife!`, `while`, `for`, `forin`, `match`, `lambda`, `main`, `extern`, `type`.
- **The documentation**: the command *mfox: Open the documentation* runs `mfox doc`, in English or in French.
- **Copilot knows mfox**: a summary of the language is added to Copilot Chat whenever a `.mfox` file is involved, and the complete documentation is available to it as a skill, so it does not write Python by mistake.

## Install

- **From VS Code**: open the Extensions view (`Ctrl+Shift+X`), search for **mfox** and install it. It is on the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=maximegg.mfox) and on [Open VSX](https://open-vsx.org/extension/maximegg/mfox) (VSCodium and other editors).
- **From a `.vsix` file**: download it from the [Releases](https://github.com/maximegg/mfox-vscode/releases), then run `code --install-extension mfox-<version>.vsix`, or use *Install from VSIX…* in the `…` menu of the Extensions view.
- **From the sources**: the extension has no dependency and no build step.
  ```
  git clone https://github.com/maximegg/mfox-vscode
  cd mfox-vscode
  npx @vscode/vsce package
  code --install-extension mfox-*.vsix
  ```

## Requirements

[mfox](https://github.com/maximegg/mfox) itself must be installed: see [its install instructions](https://github.com/maximegg/mfox#install). The extension looks for `mfox` in the `PATH`; otherwise, set `mfox.compiler.path`.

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

## License

Copyright 2026 maximegg. Licensed under the [Apache License 2.0](LICENSE).
