// CodeMirror 6, wrapped: the rest of the app never imports @codemirror (outtrue wrapped-libraries).
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState, RangeSetBuilder, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, drawSelection, EditorView, GutterMarker, gutterLineClass, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, type DecorationSet } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { useEffect, useId, useRef } from 'react';
import { cn } from '../cn';

export interface CodeEditorProps {
  /** Accessible name of the editing area. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Ctrl+Enter (Cmd+Enter on macOS). */
  onRun?: () => void;
  /** 1-based line to mark as the error line, or null. */
  errorLine?: number | null;
  /** Shows the code but refuses edits (a locked layer). */
  readOnly?: boolean;
  /** Names to offer as you type, besides JavaScript's own: globals, and members as "geo.circle". */
  completions?: readonly CodeCompletion[];
  className?: string;
}

export interface CodeCompletion {
  /** The name, or a dotted member such as geo.circle. */
  label: string;
  /** Shown after the name, such as a signature. */
  detail?: string;
  /** A sentence about it, shown beside the list. */
  info?: string;
  type?: 'function' | 'variable' | 'constant' | 'namespace' | 'property';
}

/** Completes globals, and after a dot the members of a known global (geo., nodes., ctx.). */
function completeFrom(list: readonly CodeCompletion[]) {
  return (cx: CompletionContext): CompletionResult | null => {
    const word = cx.matchBefore(/[\w$]+(?:\.[\w$]*)*/);
    if (!word || (word.from === word.to && !cx.explicit)) return null;
    const dot = word.text.lastIndexOf('.');
    const owner = dot < 0 ? '' : word.text.slice(0, dot + 1);
    const options = list
      .filter(c => (owner ? c.label.startsWith(owner) && !c.label.slice(owner.length).includes('.') : !c.label.includes('.')))
      .map(c => ({ label: owner ? c.label.slice(owner.length) : c.label, detail: c.detail, info: c.info, type: c.type }));
    if (!options.length) return null;
    return { from: word.from + (dot < 0 ? 0 : dot + 1), options, validFor: /^[\w$]*$/ };
  };
}

const NO_COMPLETIONS: readonly CodeCompletion[] = [];

const setErrorLine = StateEffect.define<number | null>();
const errorLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) {
      if (!e.is(setErrorLine)) continue;
      const n = e.value;
      if (n === null || n < 1 || n > tr.state.doc.lines) return Decoration.none;
      return Decoration.set([Decoration.line({ class: 'cm-errorLine' }).range(tr.state.doc.line(n).from)]);
    }
    return tr.docChanged ? Decoration.none : deco.map(tr.changes);
  },
  provide: f => EditorView.decorations.from(f),
});
// The error line's number is marked too, so the line can be found by scanning the gutter.
const errorMark = new (class extends GutterMarker {
  elementClass = 'cm-errorGutter';
})();
const errorGutter = gutterLineClass.compute([errorLineField], state => {
  const b = new RangeSetBuilder<GutterMarker>();
  state.field(errorLineField).between(0, state.doc.length, from => b.add(from, from, errorMark));
  return b.finish();
});

// Syntax in one hue: weight, lightness and italics only (DESIGN.md §6.22).
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.operatorKeyword], color: 'var(--color-fg-primary)', fontWeight: '600' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--color-fg-primary)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--color-fg-primary)' },
  { tag: [t.string, t.special(t.string), t.regexp], color: 'var(--color-fg-secondary)', fontStyle: 'italic' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--color-fg-tertiary)' },
  { tag: [t.propertyName, t.variableName, t.punctuation, t.operator, t.bracket], color: 'var(--color-fg-secondary)' },
]);

const theme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: 'var(--color-surface-base)', color: 'var(--color-fg-secondary)', fontSize: 'var(--font-size-ui)' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--font-family-sans)', lineHeight: '20px', fontFeatureSettings: 'var(--font-features-code)', fontVariantNumeric: 'tabular-nums slashed-zero', overscrollBehavior: 'contain' },
    '.cm-content': { padding: 'var(--space-4) 0', caretColor: 'var(--color-fg-primary)' },
    '.cm-cursor': { borderLeftColor: 'var(--color-fg-primary)', borderLeftWidth: '2px' },
    '.cm-gutters': { backgroundColor: 'var(--color-surface-base)', color: 'var(--color-fg-gutter)', border: 'none', paddingInlineStart: 'var(--space-4)' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--color-fg-secondary)' },
    '.cm-activeLine': { backgroundColor: 'var(--color-control-rest)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--color-control-selected)' },
    '.cm-matchingBracket': { backgroundColor: 'transparent', outline: 'var(--border-width-hairline) solid var(--color-line-strong)' },
    '.cm-tooltip': { backgroundColor: 'var(--color-surface-raised)', border: 'var(--border-width-hairline) solid var(--color-line-subtle)', color: 'var(--color-fg-secondary)' },
    '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-family-sans)', fontSize: 'var(--font-size-caption)', maxHeight: '220px' },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: 'var(--space-1) var(--space-3)', lineHeight: 'var(--font-leading-snug)' },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--color-control-selected)', color: 'var(--color-fg-primary)' },
    '.cm-completionMatchedText': { textDecoration: 'none', color: 'var(--color-fg-primary)', fontWeight: '600' },
    '.cm-completionDetail': { marginInlineStart: 'var(--space-3)', fontStyle: 'normal', color: 'var(--color-fg-tertiary)' },
    '.cm-completionInfo': { padding: 'var(--space-2) var(--space-3)', maxWidth: '320px', fontSize: 'var(--font-size-caption)' },
    '.cm-gutterElement.cm-errorGutter': { color: 'var(--color-fg-primary)', fontWeight: 'var(--font-weight-semibold)', backgroundColor: 'var(--color-control-rest)' },
    '.cm-errorLine': { textDecoration: 'underline wavy var(--color-fg-primary) 1px', textUnderlineOffset: '4px', backgroundColor: 'var(--color-control-rest)' },
  },
  { dark: true },
);

/** The code editor: Inter with code features, one-hue syntax, Ctrl+Enter runs, Escape then Tab leaves. */
export function CodeEditor({ label, value, onChange, onRun, errorLine = null, readOnly = false, completions = NO_COMPLETIONS, className }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  // Two editors on one page must not share the help text's id.
  const helpId = useId();
  const view = useRef<EditorView | null>(null);
  const editable = useRef(new Compartment());
  const latest = useRef({ onChange, onRun, completions });
  useEffect(() => {
    latest.current = { onChange, onRun, completions };
  });

  useEffect(() => {
    if (!host.current) return;
    const appSource = (cx: CompletionContext) => completeFrom(latest.current.completions)(cx);
    const runKey = keymap.of([{ key: 'Mod-Enter', preventDefault: true, run: () => (latest.current.onRun?.(), true) }]);
    const extensions: Extension[] = [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      javascript(),
      closeBrackets(),
      // JavaScript's own completions (keywords, names in the file) plus the app's globals.
      autocompletion({ icons: false }),
      // One source for the editor's life: completion matches results to sources by identity.
      EditorState.languageData.of(() => [{ autocomplete: appSource }]),
      syntaxHighlighting(highlight),
      runKey,
      keymap.of([...closeBracketsKeymap, ...completionKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
      errorLineField,
      errorGutter,
      editable.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
      theme,
      EditorView.contentAttributes.of({ 'aria-label': label, 'aria-describedby': helpId }),
      EditorView.updateListener.of(u => u.docChanged && latest.current.onChange(u.state.doc.toString())),
    ];
    const v = new EditorView({ parent: host.current, state: EditorState.create({ doc: value, extensions }) });
    view.current = v;
    return () => {
      v.destroy();
      view.current = null;
    };
    // The editor is created once; value and errorLine are pushed in by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [label]);

  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  const marked = useRef<number | null>(null);
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    // Nothing to mark and nothing marked: no transaction, so typing is not interrupted (completion).
    if (errorLine === null && marked.current === null) return;
    marked.current = errorLine;
    const effects: StateEffect<unknown>[] = [setErrorLine.of(errorLine)];
    if (errorLine && errorLine >= 1 && errorLine <= v.state.doc.lines) effects.push(EditorView.scrollIntoView(v.state.doc.line(errorLine).from, { y: 'center' }));
    v.dispatch({ effects });
  }, [errorLine, value]);

  useEffect(() => {
    view.current?.dispatch({ effects: editable.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]) });
  }, [readOnly]);

  return (
    <div className={cn('relative min-h-0 overflow-hidden', className)}>
      <div ref={host} className="h-full" />
      <span id={helpId} className="visually-hidden">
        Press Control Enter to run. Press Escape then Tab to leave the editor.
      </span>
    </div>
  );
}
