import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// Base UI may only be imported inside src/design-system (DESIGN §10): a planted import elsewhere fails lint.
it('rejects a direct @base-ui/react import outside the design system', { timeout: 60_000 }, () => {
  const file = 'src/features/zz-lint-probe.tsx';
  writeFileSync(file, "import { Menu } from '@base-ui/react/menu';\n\nexport const Probe = Menu.Root;\n");
  try {
    const r = spawnSync('npx', ['oxlint', file], { encoding: 'utf8', shell: true });
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain('wrapped-libraries');
  } finally {
    rmSync(file, { force: true });
  }
});
