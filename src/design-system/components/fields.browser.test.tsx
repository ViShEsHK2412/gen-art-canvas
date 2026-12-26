import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { ColorField, normalizeHex } from './color-field';
import { TextField } from './fields';

let root: Root | null = null;
let host: HTMLElement | null = null;
async function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
}
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});

function Colour({ start, changes }: { start: string; changes: string[] }) {
  const [v, setV] = useState(start);
  return <ColorField label="Ink" value={v} onChange={c => (changes.push(c), setV(c))} />;
}
// Colour values the user typed: test data, not styling.
const HALF_RED = '#ff000080';
const NAVY = '#112233';
const hex = () => document.querySelector<HTMLInputElement>('.color-field__hex')!;

describe('ColorField', () => {
  it('reads 3, 4, 6 and 8 digits, so a colour with alpha survives being typed', () => {
    expect(normalizeHex('abc')).toBe('#aabbcc');
    expect(normalizeHex('#AABBCC80')).toBe('#aabbcc80');
    expect(normalizeHex('abcd')).toBe('#aabbccdd');
    expect(normalizeHex('abcde')).toBeNull();
  });

  it('commits nothing when tabbed through, and keeps the alpha of an 8-digit value', async () => {
    const changes: string[] = [];
    await mount(<Colour start={HALF_RED} changes={changes} />);
    expect(hex().value).toBe('FF000080');
    hex().focus();
    await userEvent.tab();
    expect(changes).toEqual([]);
  });

  it('marks text it cannot read as invalid, and Escape puts the colour back', async () => {
    const changes: string[] = [];
    await mount(<Colour start={NAVY} changes={changes} />);
    await userEvent.click(hex());
    await userEvent.clear(hex());
    await userEvent.type(hex(), 'ZZ');
    expect(hex().getAttribute('aria-invalid')).toBe('true');
    await userEvent.keyboard('{Escape}');
    expect(hex().value).toBe('112233');
    expect(hex().hasAttribute('aria-invalid')).toBe(false);
    await userEvent.clear(hex());
    await userEvent.type(hex(), '0f0{Enter}');
    expect(changes).toEqual(['#00ff00']);
  });
});

describe('TextField', () => {
  it('shows an error with an icon and points the input at it', async () => {
    await mount(<TextField label="Name" value="" onChange={() => {}} error="Enter a name" />);
    const input = document.querySelector('input')!;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const note = document.getElementById(input.getAttribute('aria-describedby')!)!;
    expect(note.textContent).toBe('Enter a name');
    expect(note.querySelector('.icon')).not.toBeNull();
  });
});
