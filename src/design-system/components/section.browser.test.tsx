import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { Button } from './button';
import { Switch } from './fields';
import { ParamSlider } from './param-slider';
import { PropertyRow, Section } from './section';
import { Select } from './select';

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

function Rows() {
  const [on, setOn] = useState(false);
  return (
    <Section title="Layer">
      <PropertyRow label="Visible" htmlFor="t-visible">
        <Switch id="t-visible" label="Visible" hideLabel checked={on} onChange={setOn} />
      </PropertyRow>
      <PropertyRow label="Opacity" focuses="t-opacity">
        <ParamSlider id="t-opacity" label="Opacity" value={50} min={0} max={100} step={1} onChange={() => {}} />
      </PropertyRow>
      <PropertyRow label="Blend" htmlFor="t-blend">
        <Select id="t-blend" label="Blend mode" hideLabel options={[{ value: 'a', label: 'A' }]} value="a" onChange={() => {}} />
      </PropertyRow>
    </Section>
  );
}

const label = (text: string) => [...document.querySelectorAll<HTMLElement>('.prop__label')].find(l => l.textContent === text)!;

describe('PropertyRow', () => {
  it('its label acts on the control, and every label points at something it can label', async () => {
    await mount(<Rows />);
    await userEvent.click(label('Visible'));
    expect(document.querySelector<HTMLInputElement>('#t-visible')!.checked).toBe(true);
    await userEvent.click(label('Opacity'));
    expect(document.activeElement?.id).toBe('t-opacity');
    for (const l of document.querySelectorAll('label[for]')) expect((l as HTMLLabelElement).control).not.toBeNull();
    // One name per control: a hidden label plus the row label would read "Blend Blend mode".
    expect(document.querySelector('#t-blend')!.getAttribute('aria-label')).toBe('Blend mode');
    expect(document.querySelectorAll('label[for="t-blend"]').length).toBe(1);
  });
});

describe('Section', () => {
  it('keeps its action outside the summary, so it stays usable when the section is closed', async () => {
    let resets = 0;
    await mount(
      <Section title="Transform" defaultOpen={false} action={<Button size="sm" variant="ghost" onClick={() => resets++}>Reset</Button>}>
        <p>body</p>
      </Section>,
    );
    expect(document.querySelector('summary button')).toBeNull();
    await userEvent.click(document.querySelector('.section__action button')!);
    expect(resets).toBe(1);
    expect(document.querySelector('details')!.open).toBe(false);
  });

  it('unmounts its body while closed, and remembers being opened under its key', async () => {
    localStorage.removeItem('gac.section.test:shape');
    await mount(
      <Section title="Shape" defaultOpen={false} remember="test:shape">
        <input aria-label="Width" />
      </Section>,
    );
    expect(document.querySelector('input')).toBeNull();
    await userEvent.click(document.querySelector('summary')!);
    expect(document.querySelector('input')).not.toBeNull();
    expect(localStorage.getItem('gac.section.test:shape')).toBe('1');
    // A section with the same key opens as it was left, here after a remount.
    await act(async () => root!.unmount());
    host!.remove();
    await mount(
      <Section title="Shape" defaultOpen={false} remember="test:shape">
        <input aria-label="Width" />
      </Section>,
    );
    expect(document.querySelector('details')!.open).toBe(true);
    expect(document.querySelector('input')).not.toBeNull();
    localStorage.removeItem('gac.section.test:shape');
  });
});
