// CodeMirror 6, wrapped: the rest of the app never imports @codemirror (outtrue wrapped-libraries).
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, type DecorationSet } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { useEffect, useRef } from 'react';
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
  className?: string;
}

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
    '.cm-gutters': { backgroundColor: 'var(--color-surface-base)', color: 'var(--color-fg-disabled)', border: 'none', paddingInlineStart: 'var(--space-4)' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--color-fg-secondary)' },
    '.cm-activeLine': { backgroundColor: 'var(--color-control-rest)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--color-control-selected)' },
    '.cm-matchingBracket': { backgroundColor: 'transparent', outline: '1px solid var(--color-line-strong)' },
    '.cm-errorLine': { textDecoration: 'underline wavy var(--color-fg-primary) 1px', textUnderlineOffset: '4px', backgroundColor: 'var(--color-control-rest)' },
  },
  { dark: true },
);

/** The code editor: Inter with code features, one-hue syntax, Ctrl+Enter runs, Escape then Tab leaves. */
export function CodeEditor({ label, value, onChange, onRun, errorLine = null, readOnly = false, className }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const editable = useRef(new Compartment());
  const latest = useRef({ onChange, onRun });
  useEffect(() => {
    latest.current = { onChange, onRun };
  });

  useEffect(() => {
    if (!host.current) return;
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
      syntaxHighlighting(highlight),
      runKey,
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      errorLineField,
      editable.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
      theme,
      EditorView.contentAttributes.of({ 'aria-label': label, 'aria-describedby': 'code-editor-help' }),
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

  useEffect(() => {
    const v = view.current;
    if (!v) return;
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
      <span id="code-editor-help" className="visually-hidden">
        Press Control Enter to run. Press Escape then Tab to leave the editor.
      </span>
    </div>
  );
}
