/**
 * The design system a restaurant can customise, and the one place that turns
 * stored settings into values the public site renders with.
 *
 * Both the storefront and the manager preview import from here, so a preview
 * cannot drift from the real page: they are the same function over the same
 * data. Everything the owner can change is declared once, below, and the
 * manager form, the API schema and the renderer all read that declaration.
 */

export type HomeLayout = 'classic' | 'split' | 'minimal';
export type HeroStyle = 'image_overlay' | 'solid' | 'split' | 'banner';
export type MenuLayout = 'list' | 'grid' | 'compact';

export type SectionKey = 'actions' | 'featured' | 'about' | 'hours' | 'dineIn';
export const SECTION_KEYS: SectionKey[] = ['actions', 'featured', 'about', 'hours', 'dineIn'];

export const SECTION_LABELS: Record<SectionKey, { label: string; hint: string }> = {
  actions: { label: 'Quick actions', hint: 'Message, reserve and order-ahead cards.' },
  featured: { label: 'From the kitchen', hint: 'Featured dishes with photos.' },
  about: { label: 'The room', hint: 'Description, cuisine and price.' },
  hours: { label: 'Opening calendar', hint: 'A month calendar of opening hours, plus the address.' },
  dineIn: { label: 'Already seated?', hint: 'Prompt to order from the table and track orders.' },
};

export const HOME_LAYOUTS: { value: HomeLayout; label: string; hint: string }[] = [
  { value: 'classic', label: 'Classic', hint: 'Full-width photo, then your welcome text and sections.' },
  { value: 'split', label: 'Split', hint: 'Photo beside the welcome text on wide screens.' },
  { value: 'minimal', label: 'Minimal', hint: 'Text-led, no hero image. Quiet and typographic.' },
];

export const HERO_STYLES: { value: HeroStyle; label: string; hint: string }[] = [
  { value: 'image_overlay', label: 'Full-width photo', hint: 'Your photo across the top, headline beneath it.' },
  { value: 'solid', label: 'Solid colour', hint: 'Your primary colour as the backdrop.' },
  { value: 'split', label: 'Photo beside text', hint: 'Photo on one side, text on the other.' },
  { value: 'banner', label: 'Wide banner', hint: 'Short photo strip with the text beneath.' },
];

/**
 * The hero treatment actually rendered, once the two settings are reconciled.
 *
 * `homeLayout` and `heroStyle` overlap: both can express "photo beside text" and
 * both can express "no photo". Combining them with an OR chain let a hero style
 * silently override the layout the owner chose — "Classic" rendered a split hero
 * under three of the four hero styles. The layout is the page structure, so it
 * decides, and `heroStyle` only refines the hero on the layout that has one.
 *
 * `photo` is a full-width, untinted photograph: the owner picked the image as
 * their hero, so the primary colour styles the rest of the page rather than
 * tinting the picture.
 *
 * Pure and shared: the storefront and the settings preview used to duplicate the
 * OR chain and could disagree about what the same settings render.
 */
export type HeroTreatment = 'photo' | 'split' | 'banner' | 'solid';

export function resolveHero(layout: HomeLayout, style: HeroStyle): HeroTreatment {
  if (layout === 'minimal') return 'solid';
  if (layout === 'split') return 'split';
  switch (style) {
    case 'solid':
      return 'solid';
    case 'split':
      return 'split';
    case 'banner':
      return 'banner';
    default:
      return 'photo';
  }
}

/** Whether the resolved treatment puts the hero photograph on the page. */
export function heroShowsPhoto(treatment: HeroTreatment): boolean {
  return treatment !== 'solid';
}

export const MENU_LAYOUTS: { value: MenuLayout; label: string; hint: string }[] = [
  { value: 'list', label: 'List', hint: 'Photo beside each dish, two per row.' },
  { value: 'grid', label: 'Grid', hint: 'Large photo tiles.' },
  { value: 'compact', label: 'Compact', hint: 'Dense text list, no photos. Fast to scan.' },
];

/**
 * Fonts are limited to what `next/font` already loads plus a few stacks that
 * need no download. Offering an arbitrary Google font would mean a runtime
 * fetch and a layout shift, so the catalogue is deliberate and closed.
 */
export type FontKey =
  | 'fraunces'
  | 'inter'
  | 'georgia'
  | 'system'
  | 'helvetica'
  | 'courier'
  | 'palatino';

export type FontOption = {
  key: FontKey;
  label: string;
  /** CSS font-family stack, already quoted for direct interpolation. */
  stack: string;
  /** Grouped in the picker so owners can tell a serif heading from a sans body. */
  kind: 'serif' | 'sans' | 'mono';
};

export const FONTS: FontOption[] = [
  { key: 'fraunces', label: 'Fraunces (editorial serif)', stack: 'var(--font-display), Georgia, serif', kind: 'serif' },
  { key: 'georgia', label: 'Georgia', stack: 'Georgia, "Times New Roman", serif', kind: 'serif' },
  { key: 'palatino', label: 'Palatino', stack: '"Palatino Linotype", Palatino, "Book Antiqua", serif', kind: 'serif' },
  { key: 'inter', label: 'Inter (clean sans)', stack: 'var(--font-body), system-ui, sans-serif', kind: 'sans' },
  { key: 'system', label: 'System UI', stack: 'system-ui, -apple-system, "Segoe UI", sans-serif', kind: 'sans' },
  { key: 'helvetica', label: 'Helvetica', stack: 'Helvetica, Arial, sans-serif', kind: 'sans' },
  { key: 'courier', label: 'Courier', stack: '"Courier New", Courier, monospace', kind: 'mono' },
];

export const FONT_KEYS = FONTS.map((font) => font.key);

export function fontStack(key: string): string {
  return (FONTS.find((font) => font.key === key) ?? FONTS[0]).stack;
}

export type ThemeSettings = {
  name: string;
  tagline: string | null;
  taglineVisible: boolean;
  logoUrl: string | null;
  logoText: string | null;
  primaryColor: string;
  backgroundColor: string;
  buttonColor: string;
  headingFont: string;
  bodyFont: string;
  homeLayout: HomeLayout;
  heroStyle: HeroStyle;
  heroHeadline: string | null;
  heroSubheadline: string | null;
  heroImageUrl: string | null;
  menuLayout: MenuLayout;
  menuColumns: number;
  sections: Record<SectionKey, boolean>;
};

/**
 * Normalises whatever is in the row into a complete theme.
 *
 * A restaurant provisioned before this feature has nulls in the newer columns
 * and no `sections` object. Rather than teach every call site to coalesce, the
 * defaults are applied once, here, so the renderer only ever sees a full theme.
 */
export function resolveTheme(input: {
  name: string;
  tagline?: string | null;
  tagline_visible?: boolean | null;
  logo_url?: string | null;
  logo_text?: string | null;
  primary_color?: string | null;
  background_color?: string | null;
  button_color?: string | null;
  accent_color?: string | null;
  heading_font?: string | null;
  body_font?: string | null;
  home_layout?: string | null;
  hero_style?: string | null;
  hero_headline?: string | null;
  hero_subheadline?: string | null;
  hero_image_url?: string | null;
  menu_layout?: string | null;
  menu_columns?: number | null;
  sections?: unknown;
}): ThemeSettings {
  return {
    name: input.name,
    tagline: input.tagline ?? null,
    taglineVisible: input.tagline_visible ?? true,
    logoUrl: input.logo_url ?? null,
    logoText: input.logo_text ?? null,
    // `accent_color` predates this feature and is what older rows set, so it is
    // the fallback rather than a hardcoded orange.
    primaryColor: safeColor(input.primary_color) ?? safeColor(input.accent_color) ?? '#c2410c',
    backgroundColor: safeColor(input.background_color) ?? '#fdfbf7',
    buttonColor: safeColor(input.button_color) ?? safeColor(input.accent_color) ?? '#c2410c',
    headingFont: FONT_KEYS.includes(input.heading_font as FontKey) ? (input.heading_font as string) : 'fraunces',
    bodyFont: FONT_KEYS.includes(input.body_font as FontKey) ? (input.body_font as string) : 'inter',
    homeLayout: pick(input.home_layout, ['classic', 'split', 'minimal'], 'classic'),
    heroStyle: pick(input.hero_style, ['image_overlay', 'solid', 'split', 'banner'], 'image_overlay'),
    heroHeadline: input.hero_headline ?? null,
    heroSubheadline: input.hero_subheadline ?? null,
    heroImageUrl: input.hero_image_url ?? null,
    menuLayout: pick(input.menu_layout, ['list', 'grid', 'compact'], 'list'),
    menuColumns: clampColumns(input.menu_columns),
    sections: resolveSections(input.sections),
  };
}

function pick<T extends string>(value: string | null | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function clampColumns(value: number | null | undefined): number {
  if (!Number.isFinite(value)) return 2;
  return Math.min(3, Math.max(1, Math.round(value as number)));
}

function resolveSections(raw: unknown): Record<SectionKey, boolean> {
  const defaults: Record<SectionKey, boolean> = {
    actions: true,
    featured: true,
    about: true,
    hours: true,
    dineIn: true,
  };
  if (!raw || typeof raw !== 'object') return defaults;
  const source = raw as Record<string, unknown>;
  for (const key of SECTION_KEYS) {
    if (typeof source[key] === 'boolean') defaults[key] = source[key] as boolean;
  }
  return defaults;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Only a plain hex colour is accepted, because these are interpolated into CSS. */
export function safeColor(value: string | null | undefined): string | null {
  return value && HEX.test(value) ? value : null;
}

/**
 * Relative luminance, used to pick readable text on a custom background.
 *
 * An owner choosing a pale background and white text would make the site
 * unreadable, so the renderer asks for the contrast-safe choice instead of
 * trusting the colour to be sensible.
 */
export function luminance(hex: string): number {
  const value = safeColor(hex) ?? '#ffffff';
  const [r, g, b] = [1, 3, 5].map((offset) => {
    const channel = parseInt(value.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function isDark(hex: string): boolean {
  return luminance(hex) < 0.5;
}

/** Black or white, whichever reads better on the given background. */
export function readableOn(hex: string): string {
  return isDark(hex) ? '#ffffff' : '#1a1a1a';
}

/**
 * Mixes a colour toward white (amount > 0) or black (amount < 0), 0..1.
 * Used for hover states and soft tints without shipping a full colour library.
 */
export function shade(hex: string, amount: number): string {
  const value = safeColor(hex) ?? '#000000';
  const target = amount >= 0 ? 255 : 0;
  const ratio = Math.abs(amount);
  const channels = [1, 3, 5].map((offset) => {
    const channel = parseInt(value.slice(offset, offset + 2), 16);
    return Math.round(channel + (target - channel) * ratio);
  });
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Blends `from` toward `to`. Needed because `shade` can only lighten or darken:
 * dimming white text on a dark background means mixing it toward that
 * background, which shade cannot express.
 */
export function mix(from: string, to: string, amount: number): string {
  const a = safeColor(from) ?? '#000000';
  const b = safeColor(to) ?? '#000000';
  const ratio = Math.min(1, Math.max(0, amount));
  const channels = [1, 3, 5].map((offset) => {
    const start = parseInt(a.slice(offset, offset + 2), 16);
    const end = parseInt(b.slice(offset, offset + 2), 16);
    return Math.round(start + (end - start) * ratio);
  });
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/** A soft tint of a colour, for chips and highlight blocks. */
export function tint(hex: string, amount = 0.9): string {
  return shade(hex, amount);
}

/**
 * CSS custom properties for a themed subtree.
 *
 * Applied as an inline style on the guest site's wrapper, so every descendant
 * inherits the restaurant's palette and typography. The storefront's own
 * Tailwind classes read these variables, which is why changing a setting here
 * changes what the guest sees rather than only what the owner sees.
 */
export function themeStyle(theme: ThemeSettings): React.CSSProperties {
  const surface = theme.backgroundColor;
  const onSurface = readableOn(surface);
  const buttonText = readableOn(theme.buttonColor);
  const dark = isDark(surface);
  // Surfaces step away from the background: on light themes cards are white
  // (raised), on dark themes they are a lighter shade (also raised). The two
  // "sunken" tones go the other way, for chips and inset blocks.
  const card = dark ? shade(surface, 0.1) : '#ffffff';
  const sunken = dark ? shade(surface, -0.18) : tint(theme.primaryColor, 0.94);
  return {
    '--site-primary': theme.primaryColor,
    '--site-primary-soft': tint(theme.primaryColor, 0.88),
    '--site-primary-strong': shade(theme.primaryColor, -0.18),
    '--site-button': theme.buttonColor,
    '--site-button-hover': shade(theme.buttonColor, -0.14),
    '--site-button-text': buttonText,
    '--site-bg': surface,
    '--site-surface': card,
    '--site-sunken': sunken,
    '--site-text': onSurface,
    // Muted text must stay readable: on a dark surface it is the light text
    // pulled part-way back toward the background, not a fixed grey.
    '--site-muted': dark ? mix(onSurface, surface, 0.32) : '#5f5850',
    '--site-border': dark ? shade(surface, 0.22) : tint(theme.primaryColor, 0.82),
    '--site-heading-font': fontStack(theme.headingFont),
    '--site-body-font': fontStack(theme.bodyFont),
    '--site-scheme': dark ? 'dark' : 'light',
    '--site-card': card,
    '--site-card-text': onSurface,
    // Overlays sit on photography, so they are always dark and always light text.
    '--site-on-dark': '#ffffff',
    ...statusVars(surface),
  } as React.CSSProperties;
}

/**
 * Status colours, kept semantic rather than themed.
 *
 * A guest must be able to tell "confirmed" from "rejected" at a glance, so the
 * hues stay amber/green/red no matter what palette the owner picked. What does
 * change is the surface they sit on: a pale amber chip with dark text works on
 * a cream page and disappears on a near-black one, so dark themes get the same
 * hues at low opacity with a lighter text tone. The mapping is a function of
 * the background, which is why it is resolved once in `themeStyle` and emitted
 * as variables rather than recomputed inside the badge component.
 */
export type StatusTone = { bg: string; text: string; ring: string };

export const STATUS_KEYS = [
  'submitted',
  'accepted',
  'preparing',
  'ready',
  'completed',
  'rejected',
  'cancelled',
  'pending',
  'confirmed',
  'seated',
] as const;

const STATUS_HUES: Record<string, { light: string; dark: string }> = {
  submitted: { light: '#b45309', dark: '#fbbf24' },
  pending: { light: '#b45309', dark: '#fbbf24' },
  accepted: { light: '#1d4ed8', dark: '#93c5fd' },
  seated: { light: '#1d4ed8', dark: '#93c5fd' },
  preparing: { light: '#7c3aed', dark: '#c4b5fd' },
  ready: { light: '#15803d', dark: '#6ee7b7' },
  confirmed: { light: '#15803d', dark: '#6ee7b7' },
  rejected: { light: '#b91c1c', dark: '#fca5a5' },
  cancelled: { light: '#52525b', dark: '#a1a1aa' },
  completed: { light: '#52525b', dark: '#a1a1aa' },
};

export function statusTone(status: string, background: string): StatusTone {
  const dark = isDark(background);
  const hues = STATUS_HUES[status] ?? STATUS_HUES.completed;
  const hue = dark ? hues.dark : hues.light;
  // The tint is mixed from the surface itself, so a chip never punches a hole
  // in the card it sits on.
  return {
    bg: mix(hue, background, dark ? 0.84 : 0.9),
    text: hue,
    ring: mix(hue, background, dark ? 0.6 : 0.55),
  };
}

function statusVars(background: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const status of STATUS_KEYS) {
    const tone = statusTone(status, background);
    vars[`--status-${status}-bg`] = tone.bg;
    vars[`--status-${status}-text`] = tone.text;
    vars[`--status-${status}-ring`] = tone.ring;
  }
  return vars;
}
