/**
 * Shared design-system class strings (see CLAUDE.md "Design System").
 *
 * Zebra rows and hovers are blood-tinted, not neutral — the real OSRS hiscores
 * alternates maroon rows, and white-tint zebra reads sterile by comparison.
 */

/** Dense table/list rows: blood zebra with a hover deepen. */
export const zebraRowClass =
  'even:bg-sanguine-red/[0.05] hover:bg-sanguine-red/[0.09]';

/** Zebra stripe only, for non-interactive rows that shouldn't light up. */
export const zebraStripeClass = 'even:bg-sanguine-red/[0.05]';

/** The gold-outlined link beside a page title: the page's one outward step. */
export const headerActionClass =
  'rounded-sm border border-osrs-gold/50 bg-gray-900 px-3 py-1.5 text-base text-osrs-gold transition-colors hover:border-osrs-gold hover:bg-osrs-gold/10';

/** Square, flat tabs: the active one gets the red fill the design system uses for selection. */
export const tabTriggerClass =
  'rounded-none px-3 text-base text-gray-400 hover:text-gray-100 data-[state=active]:bg-sanguine-red/10 data-[state=active]:text-gray-100 data-[state=active]:before:bg-sanguine-red';

/**
 * For a tab panel kept mounted (forceMount) so what it holds survives switching
 * away and back: Radix leaves such a panel visible, so an inactive one hides itself.
 */
export const tabContentClass = 'data-[state=inactive]:hidden';

/** Dense tables keep their text size on a phone and give up cell padding instead. */
export const PHONE_TABLE_SIZE = { initial: '1', sm: '2' } as const;

/** A person's name: member-red for the clan's own, gray for a guest. */
export const personNameClass = (guest: boolean) =>
  guest ? 'text-gray-400' : 'text-sanguine-bright';

/** Prose/content links: member-red, whitening on hover. */
export const proseLinkClass =
  'text-sanguine-bright transition-colors hover:text-white';
