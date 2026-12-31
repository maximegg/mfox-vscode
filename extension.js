'use strict';
const vscode = require('vscode');
const { execFile } = require('child_process');
const { analyze } = require('./checks');
const compiler = require('./compiler');
const { hover } = require('./hover');

const KINDS = {
  class: vscode.SymbolKind.Class,
  enum: vscode.SymbolKind.Enum,
  interface: vscode.SymbolKind.Interface,
  function: vscode.SymbolKind.Function,
  method: vscode.SymbolKind.Method,
  static: vscode.SymbolKind.Method,
  field: vscode.SymbolKind.Field,
  alias: vscode.SymbolKind.TypeParameter,
  constant: vscode.SymbolKind.Constant,
  variable: vscode.SymbolKind.Variable,
};

function toSymbol(doc, s) {
  const end = doc.lineAt(Math.min(s.end, doc.lineCount - 1)).range.end;
  const whole = new vscode.Range(s.line, 0, end.line, end.character);
  const name = new vscode.Range(s.line, Math.max(0, s.col), s.line, Math.max(0, s.col) + s.name.length);
  const r = new vscode.DocumentSymbol(s.name, s.kind === 'static' ? 'static' : '', KINDS[s.kind] ?? vscode.SymbolKind.Variable, whole, name);
  r.children = s.children.map(c => toSymbol(doc, c));
  return r;
}

function activate(context) {
  const lightDiags = vscode.languages.createDiagnosticCollection('mfox-checks');
  const compilerDiags = vscode.languages.createDiagnosticCollection('mfox');
  const log = vscode.window.createOutputChannel('mfox');
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
  status.command = 'mfox.showLog';
  context.subscriptions.push(lightDiags, compilerDiags, log, status);

  const config = () => vscode.workspace.getConfiguration('mfox');
  const compilerPath = () => compiler.findCompiler(config().get('compiler.path', ''));

  // ---- Light checks of the extension ----
  const runLightChecks = doc => {
    if (!config().get('checks', true)) { lightDiags.delete(doc.uri); return; }
    const { diagnostics } = analyze(doc.getText());
    lightDiags.set(doc.uri, diagnostics.map(d => {
      const r = new vscode.Diagnostic(
        new vscode.Range(d.line, d.col, d.line, d.col + d.length),
        d.message,
        d.severity === 'info' ? vscode.DiagnosticSeverity.Information : vscode.DiagnosticSeverity.Warning);
      r.source = 'mfox (extension)';
      return r;
    }));
  };

  // ---- The real compiler (mfox check) ----
  const running = new Map();     // uri -> process
  const errorLists = new Map();  // uri -> possible errors of the functions, from the last check --json
  const keys = new Map();        // uri -> number of its temporary folder
  let nextKey = 1;
  let reported = false;          // "compiler not found" is shown only once

  const showStatus = (text, tooltip) => {
    status.text = text; status.tooltip = tooltip; status.show();
  };

  const runCompiler = doc => {
    if (!config().get('compiler.enabled', true)) { compilerDiags.delete(doc.uri); status.hide(); return; }
    const key = doc.uri.toString();
    const exe = compilerPath();
    if (!keys.has(key)) keys.set(key, nextKey++);
    const options = config().get('compiler.strict', false) ? ['--strict'] : [];
    // Root of the project for imports: inferred from the imports of the file (see chooseRoot).
    if (doc.uri.scheme === 'file' && compiler.supportsRoot(exe)) {
      const folder = vscode.workspace.getWorkspaceFolder(doc.uri);
      const root = compiler.chooseRoot(doc.uri.fsPath, doc.getText(), folder ? folder.uri.fsPath : null, exe);
      if (root) options.push('--root', root);
    }
    const onDisk = doc.uri.scheme === 'file' && !doc.isDirty;
    const text = doc.getText();
    const version = doc.version;

    const previous = running.get(key);
    if (previous) { try { previous.kill(); } catch {} }

    let proc;
    try {
      proc = compiler.check(exe, onDisk ? null : text,
        doc.uri.scheme === 'file' ? doc.uri.fsPath : 'untitled.mfox', keys.get(key), options,
        (err, messages, errors) => {
          if (running.get(key) === proc) running.delete(key);
          if (doc.isClosed || doc.version !== version) return;   // a newer version is coming
          if (err) {
            compilerDiags.delete(doc.uri);
            showStatus('$(warning) mfox: no compiler', `Compiler not found (${exe}). Setting: mfox.compiler.path`);
            if (!reported) {
              reported = true;
              log.appendLine(`Cannot run "${exe}": ${err.message}`);
              log.appendLine('Install mfox (see its README) or give its path in the setting mfox.compiler.path.');
            }
            return;
          }
          reported = false;
          errorLists.set(key, errors);
          const placed = compiler.place(messages, text);
          compilerDiags.set(doc.uri, placed.map(m => {
            const d = new vscode.Diagnostic(new vscode.Range(m.l, m.start, m.lEnd, m.end), m.message,
              m.severity === 'error' ? vscode.DiagnosticSeverity.Error
                : m.severity === 'notice' ? vscode.DiagnosticSeverity.Hint : vscode.DiagnosticSeverity.Warning);
            d.source = 'mfox';
            return d;
          }));
          // A notice (naming convention) is never counted: it is shown as a discreet hint.
          const nErrors = messages.filter(m => m.severity === 'error').length;
          const nWarnings = messages.filter(m => m.severity === 'warning').length;
          showStatus(nErrors ? `$(error) mfox: ${nErrors}` : (nWarnings ? `$(warning) mfox: ${nWarnings}` : '$(check) mfox'),
            `Checked by ${exe} check`);
        }, compiler.supportsJson(exe));
    } catch (e) {
      log.appendLine(`Error while running the compiler: ${e.message}`);
      return;
    }
    running.set(key, proc);
  };

  const checkAll = doc => {
    if (doc.languageId !== 'mfox') return;
    runLightChecks(doc);
    runCompiler(doc);
  };

  // ---- mfox doc: opens a page of the documentation in the browser ----
  const openDoc = page => {
    const exe = compilerPath();
    const args = ['doc', '--url'];
    if (config().get('doc.language', 'en') === 'fr') args.push('--lang', 'fr');
    if (page) args.push(String(page));
    execFile(exe, args, { timeout: 5000 }, (err, stdout, stderr) => {
      const url = String(stdout).trim();
      if (err || !url) {
        vscode.window.showErrorMessage(`mfox doc: ${String(stderr).trim() || (err && err.message) || 'no answer'}`);
        return;
      }
      vscode.env.openExternal(vscode.Uri.parse(url));
    });
  };

  const timers = new Map();
  context.subscriptions.push(
    vscode.commands.registerCommand('mfox.showLog', () => log.show()),
    vscode.commands.registerCommand('mfox.check', () => {
      const ed = vscode.window.activeTextEditor;
      if (ed) checkAll(ed.document);
    }),
    vscode.commands.registerCommand('mfox.openDoc', async page => {
      if (typeof page !== 'string') {
        page = await vscode.window.showInputBox({ prompt: 'mfox doc: a page or a word to search (empty: the home page)' });
        if (page === undefined) return;
      }
      openDoc(page.trim());
    }),
    vscode.languages.registerHoverProvider({ language: 'mfox' }, {
      provideHover: (doc, pos) => {
        if (!config().get('hovers', true)) return null;
        const r = hover(doc.getText(), pos.line, pos.character);
        // Possible errors, when the word is the name of a function followed by "(".
        let failure = null;
        const wordRange = doc.getWordRangeAtPosition(pos, /[A-Za-z_]\w*/);
        if (wordRange && /^\s*(\[[^\]]*\]\s*)?\(/.test(doc.lineAt(pos.line).text.slice(wordRange.end.character)))
          failure = compiler.errorsText(errorLists.get(doc.uri.toString()) || [], doc.getText(wordRange));
        if (!r && !failure) return null;
        const md = new vscode.MarkdownString([r && r.md, failure].filter(Boolean).join('\n\n---\n\n'));
        md.isTrusted = { enabledCommands: ['mfox.openDoc'] };   // the "mfox doc …" links
        return new vscode.Hover(md, r ? new vscode.Range(pos.line, r.start, pos.line, r.end) : wordRange);
      },
    }),
    // Format Document (and format on save, if the user turned it on): `mfox fmt -`, from mfox 1.3.
    vscode.languages.registerDocumentFormattingEditProvider({ language: 'mfox' }, {
      provideDocumentFormattingEdits: doc => new Promise(resolve => {
        const exe = compilerPath();
        if (!compiler.supportsFmt(exe)) {
          vscode.window.showWarningMessage('mfox: formatting needs mfox 1.3 or later (mfox fmt).');
          return resolve([]);
        }
        const text = doc.getText();
        compiler.format(exe, text, (err, formatted, error) => {
          if (err) {
            vscode.window.showErrorMessage(`mfox fmt: compiler not found (${exe}). Setting: mfox.compiler.path`);
            return resolve([]);
          }
          if (formatted === null) {                    // a syntax error: the text is left as it is
            vscode.window.setStatusBarMessage(`mfox fmt: not formatted, ${error.split('\n')[0] || 'no answer'}`, 5000);
            return resolve([]);
          }
          if (formatted === text) return resolve([]);
          const all = new vscode.Range(doc.positionAt(0), doc.positionAt(text.length));
          resolve([vscode.TextEdit.replace(all, formatted)]);
        });
      }),
    }),
    vscode.languages.registerDocumentSymbolProvider({ language: 'mfox' }, {
      provideDocumentSymbols: doc => analyze(doc.getText()).symbols.map(s => toSymbol(doc, s)),
    }),
    vscode.workspace.onDidOpenTextDocument(checkAll),
    vscode.workspace.onDidSaveTextDocument(checkAll),
    vscode.workspace.onDidChangeTextDocument(e => {
      if (e.document.languageId !== 'mfox' || e.contentChanges.length === 0) return;
      const key = e.document.uri.toString();
      clearTimeout(timers.get(key));
      timers.set(key, setTimeout(() => { timers.delete(key); checkAll(e.document); },
        config().get('compiler.delay', 400)));
    }),
    vscode.workspace.onDidCloseTextDocument(doc => {
      const key = doc.uri.toString();
      lightDiags.delete(doc.uri); compilerDiags.delete(doc.uri); errorLists.delete(key);
      clearTimeout(timers.get(key)); timers.delete(key);
      const p = running.get(key); if (p) { try { p.kill(); } catch {} running.delete(key); }
    }),
    vscode.window.onDidChangeActiveTextEditor(ed => { if (!ed || ed.document.languageId !== 'mfox') status.hide(); else checkAll(ed.document); }),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('mfox')) { reported = false; compiler.forgetHelps(); vscode.workspace.textDocuments.forEach(checkAll); }
    }),
    { dispose: () => { for (const p of running.values()) { try { p.kill(); } catch {} } compiler.cleanUp(); } },
  );
  vscode.workspace.textDocuments.forEach(checkAll);
}

function deactivate() { compiler.cleanUp(); }

module.exports = { activate, deactivate };
