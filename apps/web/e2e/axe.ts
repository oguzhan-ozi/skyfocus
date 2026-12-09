import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Fails on any WCAG 2.1 A/AA problem axe finds on the screen as it is now (M11 acceptance). */
export async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const found = violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  );
  expect.soft(found).toEqual([]); // soft: one run lists the problems of every screen
  // axe let this through (a map's attribution links): Tab must not reach what screen readers skip.
  const hiddenFocus = page
    .locator(
      '[aria-hidden="true"] :is(a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]))',
    )
    .filter({ visible: true });
  expect.soft(await hiddenFocus.count(), 'focusable inside aria-hidden').toBe(0);
}
