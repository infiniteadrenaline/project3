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
export type HeroStyle = 'editorial' | 'image_overlay' | 'solid' | 'split' | 'banner';
export type MenuLayout = 'list' | 'grid' | 'compact';

/**
 * How surfaces (cards, panels, chips) are finished.
 *
 * Four treatments rather than a border-radius slider because they answer a
 * design question — "does this restaurant want its content to float, sit flat,
 * or be drawn in outline?" — that a radius number cannot.
 */
export type SurfaceTreatment = 'flat' | 'elevated' | 'outlined' | 'soft';

/** Button finish, independent of shape. */
export type ButtonStyle = 'solid' | 'soft' | 'outline' | 'underline';
export type ButtonShape = 'square' | 'rounded' | 'pill';

/** Corner treatment for photography. `arch` is a tall, rounded top. */
export type MediaShape = 'square' | 'rounded' | 'arch';

export type NavStyle = 'solid' | 'transparent' | 'centered';

/** A faint background pattern. Deliberately CSS-only, so nothing to download. */
export type Texture = 'none' | 'grain' | 'dots' | 'lines';

/** How the menu overview presents dishes. */
export type MenuStyle = 'cards' | 'editorial' | 'bare';
/** How a single dish page is composed. */
export type DishLayout = 'editorial' | 'immersive' | 'compact';
/** How a dish's photographs are arranged. */
export type GalleryStyle = 'strip' | 'mosaic' | 'stack';
/** How featured dishes are presented on the homepage. */
export type FeaturedStyle = 'cards' | 'spotlight' | 'list';
/** How events are presented. */
export type EventsStyle = 'list' | 'cards' | 'poster';
/** How opening hours are presented. */
export type HoursStyle = 'calendar' | 'list';

export type SectionKey = 'actions' | 'featured' | 'events' | 'about' | 'hours' | 'dineIn';
export const SECTION_KEYS: SectionKey[] = ['actions', 'featured', 'events', 'about', 'hours', 'dineIn'];

export const SECTION_LABELS: Record<SectionKey, { label: string; hint: string }> = {
  actions: { label: 'Quick actions', hint: 'Message, reserve and order-ahead cards.' },
  featured: { label: 'From the kitchen', hint: 'Featured dishes with photos.' },
  events: { label: 'What’s on', hint: 'Upcoming events and experiences.' },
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
  {
    value: 'editorial',
    label: 'Editorial',
    hint: 'A full-bleed photo with the headline set over it, in the house style.',
  },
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
export type HeroTreatment = 'editorial' | 'photo' | 'split' | 'banner' | 'solid';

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
    case 'editorial':
      return 'editorial';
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
  | 'playfair'
  | 'dm-serif'
  | 'anton'
  | 'inter'
  | 'dm-sans'
  | 'cormorant'
  | 'montserrat'
  | 'space-grotesk'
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
  kind: 'serif' | 'sans' | 'mono' | 'display';
};

export const FONTS: FontOption[] = [
  { key: 'fraunces', label: 'Fraunces (editorial serif)', stack: 'var(--font-display), Georgia, serif', kind: 'serif' },
  { key: 'playfair', label: 'Playfair Display (high contrast)', stack: 'var(--font-editorial), Georgia, serif', kind: 'serif' },
  { key: 'dm-serif', label: 'DM Serif Display (classic)', stack: 'var(--font-classic), Georgia, serif', kind: 'serif' },
  { key: 'georgia', label: 'Georgia', stack: 'Georgia, "Times New Roman", serif', kind: 'serif' },
  { key: 'palatino', label: 'Palatino', stack: '"Palatino Linotype", Palatino, "Book Antiqua", serif', kind: 'serif' },
  { key: 'anton', label: 'Anton (condensed poster)', stack: 'var(--font-poster), "Arial Narrow", sans-serif', kind: 'display' },
  { key: 'space-grotesk', label: 'Space Grotesk (geometric)', stack: 'var(--font-geometric), system-ui, sans-serif', kind: 'sans' },
  { key: 'inter', label: 'Inter (clean sans)', stack: 'var(--font-body), system-ui, sans-serif', kind: 'sans' },
  { key: 'dm-sans', label: 'DM Sans (light humanist)', stack: 'var(--font-humanist), system-ui, sans-serif', kind: 'sans' },
  { key: 'cormorant', label: 'Cormorant Garamond (literary serif)', stack: 'var(--font-cormorant), Georgia, serif', kind: 'serif' },
  { key: 'montserrat', label: 'Montserrat (tracked geometric)', stack: 'var(--font-montserrat), Arial, sans-serif', kind: 'sans' },
  { key: 'system', label: 'System UI', stack: 'system-ui, -apple-system, "Segoe UI", sans-serif', kind: 'sans' },
  { key: 'helvetica', label: 'Helvetica', stack: 'Helvetica, Arial, sans-serif', kind: 'sans' },
  { key: 'courier', label: 'Courier', stack: '"Courier New", Courier, monospace', kind: 'mono' },
];

export const FONT_KEYS = FONTS.map((font) => font.key);

export function fontStack(key: string): string {
  return (FONTS.find((font) => font.key === key) ?? FONTS[0]).stack;
}

export const SURFACE_TREATMENTS: { value: SurfaceTreatment; label: string; hint: string }[] = [
  { value: 'elevated', label: 'Elevated', hint: 'Soft shadow, no outline. Content floats above the page.' },
  { value: 'flat', label: 'Flat', hint: 'No shadow, no outline. Quiet and graphic.' },
  { value: 'outlined', label: 'Outlined', hint: 'A single hairline, no shadow. Crisp and editorial.' },
  { value: 'soft', label: 'Soft', hint: 'A tinted fill, no border. Warm and gentle.' },
];

export const BUTTON_STYLES: { value: ButtonStyle; label: string; hint: string }[] = [
  { value: 'solid', label: 'Solid', hint: 'Filled with your button colour.' },
  { value: 'soft', label: 'Soft', hint: 'A pale tint of the button colour, with coloured text.' },
  { value: 'outline', label: 'Outline', hint: 'Transparent, with a coloured border and label.' },
  { value: 'underline', label: 'Underline', hint: 'Text only, with a rule beneath. Very editorial.' },
];

export const BUTTON_SHAPES: { value: ButtonShape; label: string }[] = [
  { value: 'rounded', label: 'Rounded' },
  { value: 'pill', label: 'Pill' },
  { value: 'square', label: 'Square' },
];

export const MEDIA_SHAPES: { value: MediaShape; label: string; hint: string }[] = [
  { value: 'rounded', label: 'Rounded', hint: 'Soft corners on every photograph.' },
  { value: 'square', label: 'Square', hint: 'Hard edges. Graphic and modern.' },
  { value: 'arch', label: 'Arch', hint: 'A tall rounded top, like a doorway.' },
];

export const NAV_STYLES: { value: NavStyle; label: string; hint: string }[] = [
  { value: 'solid', label: 'Solid bar', hint: 'A filled bar that stays pinned while you scroll.' },
  { value: 'transparent', label: 'Overlay', hint: 'Sits on top of the hero, then settles into a bar.' },
  { value: 'centered', label: 'Centred', hint: 'The wordmark centred with links beneath it.' },
];

export const TEXTURES: { value: Texture; label: string; hint: string }[] = [
  { value: 'none', label: 'None', hint: 'A clean, single-colour page.' },
  { value: 'grain', label: 'Grain', hint: 'A faint film grain. Adds warmth to flat colour.' },
  { value: 'dots', label: 'Dots', hint: 'A subtle dot grid, like a menu card.' },
  { value: 'lines', label: 'Lines', hint: 'Fine horizontal rules across the background.' },
];

export const MENU_STYLES: { value: MenuStyle; label: string; hint: string }[] = [
  { value: 'cards', label: 'Cards', hint: 'Photographs in soft cards. Friendly and scannable.' },
  { value: 'editorial', label: 'Editorial', hint: 'Large photography, generous type, fewer per row.' },
  { value: 'bare', label: 'Bare list', hint: 'Name, description and price with no photographs.' },
];

export const DISH_LAYOUTS: { value: DishLayout; label: string; hint: string }[] = [
  { value: 'editorial', label: 'Editorial', hint: 'A big photograph, then the story beside the facts.' },
  { value: 'immersive', label: 'Immersive', hint: 'Full-bleed photography with the details beneath.' },
  { value: 'compact', label: 'Compact', hint: 'Photograph and details side by side, tighter.' },
];

export const GALLERY_STYLES: { value: GalleryStyle; label: string; hint: string }[] = [
  { value: 'strip', label: 'Strip', hint: 'One main photo with thumbnails beneath.' },
  { value: 'mosaic', label: 'Mosaic', hint: 'A composed grid of every photograph.' },
  { value: 'stack', label: 'Stack', hint: 'Every photograph at full width, one after another.' },
];

export const FEATURED_STYLES: { value: FeaturedStyle; label: string; hint: string }[] = [
  { value: 'cards', label: 'Cards', hint: 'Three equal dishes in a row.' },
  { value: 'spotlight', label: 'Spotlight', hint: 'One hero dish, with two smaller beside it.' },
  { value: 'list', label: 'List', hint: 'A tight text list with prices.' },
];

export const EVENTS_STYLES: { value: EventsStyle; label: string; hint: string }[] = [
  { value: 'list', label: 'List', hint: 'A dated list. Calm and easy to scan.' },
  { value: 'cards', label: 'Cards', hint: 'A card per event with its image.' },
  { value: 'poster', label: 'Poster', hint: 'Large, image-led tiles. Loud and social.' },
];

export const HOURS_STYLES: { value: HoursStyle; label: string; hint: string }[] = [
  { value: 'calendar', label: 'Calendar', hint: 'A month grid with a panel for the selected day.' },
  { value: 'list', label: 'List', hint: 'The week as a simple list, today highlighted.' },
];

export type ThemeSettings = {
  name: string;
  tagline: string | null;
  taglineVisible: boolean;
  logoUrl: string | null;
  logoText: string | null;
  primaryColor: string;
  backgroundColor: string;
  buttonColor: string;
  /** Colour roles. Resolved from the three above when the owner has not set them. */
  surfaceColor: string;
  textColor: string;
  borderColor: string;
  secondaryColor: string;
  headingFont: string;
  bodyFont: string;
  accentFont: string;
  /** Multiplies every heading size. 1.0 is the designed baseline. */
  typeScale: number;
  bodySize: number;
  headingWeight: number;
  /** Letter-spacing in em. Negative tightens a display face, positive opens a caps label. */
  headingTracking: number;
  headingCase: 'none' | 'upper';
  surfaceTreatment: SurfaceTreatment;
  buttonStyle: ButtonStyle;
  buttonShape: ButtonShape;
  mediaShape: MediaShape;
  navStyle: NavStyle;
  texture: Texture;
  homeLayout: HomeLayout;
  heroStyle: HeroStyle;
  heroHeadline: string | null;
  heroSubheadline: string | null;
  heroImageUrl: string | null;
  menuLayout: MenuLayout;
  menuColumns: number;
  menuStyle: MenuStyle;
  dishLayout: DishLayout;
  galleryStyle: GalleryStyle;
  featuredStyle: FeaturedStyle;
  eventsStyle: EventsStyle;
  hoursStyle: HoursStyle;
  designPreset: string;
  sections: Record<SectionKey, boolean>;
  /** The order homepage sections appear in. Always a permutation of SECTION_KEYS. */
  sectionOrder: SectionKey[];
};

/**
 * A design direction: a coherent starting point, not a template.
 *
 * A preset sets tokens an owner would otherwise have to discover one by one,
 * and every one of them stays editable afterwards. The point is that choosing
 * "Social" and then tweaking two colours still lands somewhere specific,
 * instead of on the default look.
 *
 * `theme` holds the tokens that make the direction recognisable. Applying a
 * preset resets every other design token to `DESIGN_TOKEN_DEFAULTS` first, so
 * switching from one direction to another never inherits a stray uppercase
 * heading or a leftover texture. Identity fields — name, logo, hero copy,
 * section choices — are never touched by a preset.
 */
export type DesignPreset = {
  key: string;
  label: string;
  /** One line the picker shows under the name. */
  hint: string;
  /** A short description of who it suits, used as the aria description. */
  suits: string;
  swatch: [string, string, string];
  theme: Partial<ThemeSettings>;
};

/**
 * Every design token at its neutral value, i.e. the resolver's own fallback.
 *
 * `applyPreset` layers a preset on top of this, which is what makes presets
 * interchangeable: the tokens a direction does not name revert to neutral
 * instead of keeping whatever the previous direction left behind. An empty
 * string for a colour role means "derive it from the palette".
 */
export const DESIGN_TOKEN_DEFAULTS = {
  // The house palette: gold accent, wine button, warm paper ground.
  primaryColor: '#b99a5d',
  backgroundColor: '#fbf8f1',
  buttonColor: '#b99a5d',
  surfaceColor: '',
  textColor: '',
  borderColor: '',
  secondaryColor: '',
  // Playfair over DM Sans, with the reference's tight display tracking.
  headingFont: 'playfair',
  bodyFont: 'dm-sans',
  accentFont: 'dm-sans',
  typeScale: 1,
  bodySize: 1,
  headingWeight: 500,
  headingTracking: -0.045,
  headingCase: 'none',
  surfaceTreatment: 'outlined',
  buttonStyle: 'solid',
  buttonShape: 'square',
  mediaShape: 'square',
  navStyle: 'transparent',
  texture: 'none',
  homeLayout: 'classic',
  heroStyle: 'editorial',
  menuLayout: 'list',
  menuColumns: 2,
  menuStyle: 'editorial',
  dishLayout: 'editorial',
  galleryStyle: 'strip',
  featuredStyle: 'spotlight',
  eventsStyle: 'list',
  hoursStyle: 'list',
} as const satisfies Partial<ThemeSettings>;

export const DESIGN_PRESETS: DesignPreset[] = [
  {
    key: 'editorial',
    label: 'Editorial',
    hint: 'Warm paper, a high-contrast serif, generous space.',
    suits: 'Neighbourhood bistros and bakeries that want to read like a magazine.',
    swatch: ['#faf6ef', '#1c1917', '#9a3412'],
    theme: {
      primaryColor: '#9a3412',
      backgroundColor: '#faf6ef',
      buttonColor: '#1c1917',
      headingFont: 'playfair',
      bodyFont: 'inter',
      accentFont: 'inter',
      headingWeight: 500,
      headingTracking: -0.01,
      typeScale: 1.06,
      surfaceTreatment: 'flat',
      buttonStyle: 'solid',
      buttonShape: 'square',
      mediaShape: 'square',
      navStyle: 'centered',
      texture: 'grain',
      menuStyle: 'editorial',
      dishLayout: 'editorial',
      galleryStyle: 'stack',
      featuredStyle: 'spotlight',
      eventsStyle: 'list',
      hoursStyle: 'list',
      homeLayout: 'minimal',
      heroStyle: 'solid',
      menuLayout: 'list',
      menuColumns: 2,
    },
  },
  {
    key: 'social',
    label: 'Social',
    hint: 'Bold colour, condensed type, photography that shouts.',
    suits: 'Lively bars, Soweto kitchens and anywhere the room is the draw.',
    swatch: ['#120d1f', '#ff4d1c', '#f7d046'],
    theme: {
      primaryColor: '#ff4d1c',
      backgroundColor: '#120d1f',
      buttonColor: '#f7d046',
      secondaryColor: '#ff4d1c',
      headingFont: 'anton',
      bodyFont: 'space-grotesk',
      accentFont: 'space-grotesk',
      headingWeight: 400,
      headingTracking: 0.01,
      headingCase: 'upper',
      typeScale: 1.12,
      surfaceTreatment: 'flat',
      buttonStyle: 'solid',
      buttonShape: 'pill',
      mediaShape: 'rounded',
      navStyle: 'transparent',
      texture: 'dots',
      menuStyle: 'cards',
      dishLayout: 'immersive',
      galleryStyle: 'mosaic',
      featuredStyle: 'spotlight',
      eventsStyle: 'poster',
      hoursStyle: 'list',
      homeLayout: 'classic',
      heroStyle: 'image_overlay',
      menuLayout: 'grid',
      menuColumns: 2,
    },
  },
  {
    key: 'refined',
    label: 'Refined',
    hint: 'Deep ink, a quiet serif and hairline rules.',
    suits: 'Tasting menus and wine-led rooms where restraint is the point.',
    swatch: ['#0e1512', '#efe7d8', '#b08d57'],
    theme: {
      primaryColor: '#b08d57',
      backgroundColor: '#0e1512',
      buttonColor: '#b08d57',
      headingFont: 'dm-serif',
      bodyFont: 'inter',
      accentFont: 'inter',
      headingWeight: 400,
      headingTracking: 0.005,
      typeScale: 1.02,
      surfaceTreatment: 'outlined',
      buttonStyle: 'outline',
      buttonShape: 'square',
      mediaShape: 'arch',
      navStyle: 'centered',
      texture: 'none',
      menuStyle: 'editorial',
      dishLayout: 'editorial',
      galleryStyle: 'strip',
      featuredStyle: 'list',
      eventsStyle: 'list',
      hoursStyle: 'calendar',
      homeLayout: 'split',
      heroStyle: 'split',
      menuLayout: 'list',
      menuColumns: 2,
    },
  },
  {
    key: 'urban',
    label: 'Urban',
    hint: 'Concrete greys, geometric type, hard edges.',
    suits: 'Coffee bars, ramen counters and places built around a crowd.',
    swatch: ['#f4f4f5', '#18181b', '#0d9488'],
    theme: {
      primaryColor: '#0d9488',
      backgroundColor: '#f4f4f5',
      buttonColor: '#18181b',
      headingFont: 'space-grotesk',
      bodyFont: 'inter',
      accentFont: 'space-grotesk',
      headingWeight: 700,
      headingTracking: -0.03,
      typeScale: 1.04,
      surfaceTreatment: 'outlined',
      buttonStyle: 'solid',
      buttonShape: 'square',
      mediaShape: 'square',
      navStyle: 'solid',
      texture: 'lines',
      menuStyle: 'cards',
      dishLayout: 'compact',
      galleryStyle: 'mosaic',
      featuredStyle: 'cards',
      eventsStyle: 'cards',
      hoursStyle: 'calendar',
      homeLayout: 'split',
      heroStyle: 'split',
      menuLayout: 'grid',
      menuColumns: 3,
    },
  },
  {
    key: 'heritage',
    label: 'Heritage',
    hint: 'Parchment, an old serif, and slow, formal rhythm.',
    suits: 'Family restaurants, tavernas and places with a long history.',
    swatch: ['#f5efe1', '#2f2118', '#7c4a1e'],
    theme: {
      primaryColor: '#7c4a1e',
      backgroundColor: '#f5efe1',
      buttonColor: '#7c4a1e',
      headingFont: 'georgia',
      bodyFont: 'palatino',
      accentFont: 'georgia',
      headingWeight: 400,
      headingTracking: 0,
      typeScale: 1.0,
      surfaceTreatment: 'soft',
      buttonStyle: 'soft',
      buttonShape: 'rounded',
      mediaShape: 'arch',
      navStyle: 'solid',
      texture: 'grain',
      menuStyle: 'editorial',
      dishLayout: 'editorial',
      galleryStyle: 'stack',
      featuredStyle: 'list',
      eventsStyle: 'list',
      hoursStyle: 'list',
      homeLayout: 'classic',
      heroStyle: 'banner',
      menuLayout: 'list',
      menuColumns: 2,
    },
  },
];

export const PRESET_KEYS = DESIGN_PRESETS.map((preset) => preset.key);

/**
 * Applies a preset over the current theme.
 *
 * Returns the full set of form values an owner would see, so the picker can
 * populate the form and the preview without a round trip. Explicit tokens in
 * the preset win; everything else is kept from `current`, so picking a preset
 * after setting a custom logo does not drop the logo.
 */
export function applyPreset<T extends Record<string, unknown>>(current: T, key: string): T & Partial<ThemeSettings> {
  const preset = DESIGN_PRESETS.find((item) => item.key === key);
  if (!preset) return { ...current, ...DESIGN_TOKEN_DEFAULTS, designPreset: 'custom' };
  return { ...current, ...DESIGN_TOKEN_DEFAULTS, ...preset.theme, designPreset: preset.key };
}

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
  surface_color?: string | null;
  text_color?: string | null;
  border_color?: string | null;
  secondary_color?: string | null;
  heading_font?: string | null;
  body_font?: string | null;
  accent_font?: string | null;
  type_scale?: number | string | null;
  body_size?: number | string | null;
  heading_weight?: number | null;
  heading_tracking?: number | string | null;
  heading_case?: string | null;
  surface_treatment?: string | null;
  button_style?: string | null;
  button_shape?: string | null;
  media_shape?: string | null;
  nav_style?: string | null;
  texture?: string | null;
  home_layout?: string | null;
  hero_style?: string | null;
  hero_headline?: string | null;
  hero_subheadline?: string | null;
  hero_image_url?: string | null;
  menu_layout?: string | null;
  menu_columns?: number | null;
  menu_style?: string | null;
  dish_layout?: string | null;
  gallery_style?: string | null;
  featured_style?: string | null;
  events_style?: string | null;
  hours_style?: string | null;
  design_preset?: string | null;
  sections?: unknown;
  section_order?: unknown;
}): ThemeSettings {
  // The house palette: gold accent, wine button, warm paper ground.
  const primaryColor = safeColor(input.primary_color) ?? safeColor(input.accent_color) ?? '#b99a5d';
  const backgroundColor = safeColor(input.background_color) ?? '#fbf8f1';
  const dark = isDark(backgroundColor);
  return {
    name: input.name,
    tagline: input.tagline ?? null,
    taglineVisible: input.tagline_visible ?? true,
    logoUrl: input.logo_url ?? null,
    logoText: input.logo_text ?? null,
    primaryColor,
    backgroundColor,
    buttonColor: safeColor(input.button_color) ?? safeColor(input.accent_color) ?? '#b99a5d',
    // Colour roles fall back to a derivation rather than a stored value, so a
    // preset only has to store what it overrides. The surface steps away from
    // the background in the direction that reads as "raised": white on a light
    // page, a lighter shade on a dark one.
    surfaceColor: safeColor(input.surface_color) ?? (dark ? shade(backgroundColor, 0.1) : '#ffffff'),
    textColor: safeColor(input.text_color) ?? readableOn(backgroundColor),
    borderColor: safeColor(input.border_color) ?? (dark ? shade(backgroundColor, 0.22) : tint(primaryColor, 0.82)),
    secondaryColor: safeColor(input.secondary_color) ?? primaryColor,
    headingFont: FONT_KEYS.includes(input.heading_font as FontKey) ? (input.heading_font as string) : 'playfair',
    bodyFont: FONT_KEYS.includes(input.body_font as FontKey) ? (input.body_font as string) : 'dm-sans',
    accentFont: FONT_KEYS.includes(input.accent_font as FontKey) ? (input.accent_font as string) : 'dm-sans',
    typeScale: clampRange(input.type_scale, 0.8, 1.3, 1),
    bodySize: clampRange(input.body_size, 0.85, 1.25, 1),
    headingWeight: clampWeight(input.heading_weight),
    headingTracking: clampRange(input.heading_tracking, -0.06, 0.16, -0.045),
    headingCase: pick(input.heading_case, ['none', 'upper'], 'none'),
    surfaceTreatment: pick(input.surface_treatment, ['flat', 'elevated', 'outlined', 'soft'], 'outlined'),
    buttonStyle: pick(input.button_style, ['solid', 'soft', 'outline', 'underline'], 'solid'),
    buttonShape: pick(input.button_shape, ['square', 'rounded', 'pill'], 'square'),
    mediaShape: pick(input.media_shape, ['square', 'rounded', 'arch'], 'square'),
    navStyle: pick(input.nav_style, ['solid', 'transparent', 'centered'], 'transparent'),
    texture: pick(input.texture, ['none', 'grain', 'dots', 'lines'], 'none'),
    homeLayout: pick(input.home_layout, ['classic', 'split', 'minimal'], 'classic'),
    heroStyle: pick(input.hero_style, ['editorial', 'image_overlay', 'solid', 'split', 'banner'], 'editorial'),
    heroHeadline: input.hero_headline ?? null,
    heroSubheadline: input.hero_subheadline ?? null,
    heroImageUrl: input.hero_image_url ?? null,
    menuLayout: pick(input.menu_layout, ['list', 'grid', 'compact'], 'list'),
    menuColumns: clampColumns(input.menu_columns),
    menuStyle: pick(input.menu_style, ['cards', 'editorial', 'bare'], 'cards'),
    dishLayout: pick(input.dish_layout, ['editorial', 'immersive', 'compact'], 'editorial'),
    galleryStyle: pick(input.gallery_style, ['strip', 'mosaic', 'stack'], 'strip'),
    featuredStyle: pick(input.featured_style, ['cards', 'spotlight', 'list'], 'cards'),
    eventsStyle: pick(input.events_style, ['list', 'cards', 'poster'], 'list'),
    hoursStyle: pick(input.hours_style, ['calendar', 'list'], 'calendar'),
    designPreset: pick(input.design_preset, ['custom', ...PRESET_KEYS], 'custom'),
    sections: resolveSections(input.sections),
    sectionOrder: resolveSectionOrder(input.section_order),
  };
}

function pick<T extends string>(value: string | null | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Numbers arrive from Postgres `numeric` as strings, so coerce before clamping. */
function clampRange(value: number | string | null | undefined, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed * 100) / 100));
}

function clampWeight(value: number | null | undefined): number {
  const allowed = [400, 500, 600, 700, 800];
  if (typeof value !== 'number' || !allowed.includes(value)) return 500;
  return value;
}

function clampColumns(value: number | null | undefined): number {
  if (!Number.isFinite(value)) return 2;
  return Math.min(3, Math.max(1, Math.round(value as number)));
}

function resolveSections(raw: unknown): Record<SectionKey, boolean> {
  const defaults: Record<SectionKey, boolean> = {
    actions: true,
    featured: true,
    events: true,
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

/**
 * A stored order may be partial or stale — an owner who saved before a section
 * existed, or a row written by an older build. Anything unknown is dropped and
 * any missing key is appended in the canonical order, so the result is always a
 * complete permutation and the homepage never loses a section.
 */
function resolveSectionOrder(raw: unknown): SectionKey[] {
  const seen: SectionKey[] = [];
  if (Array.isArray(raw)) {
    for (const value of raw) {
      if (typeof value === 'string' && SECTION_KEYS.includes(value as SectionKey) && !seen.includes(value as SectionKey)) {
        seen.push(value as SectionKey);
      }
    }
  }
  for (const key of SECTION_KEYS) if (!seen.includes(key)) seen.push(key);
  return seen;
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
  const onSurface = theme.textColor;
  const dark = isDark(surface);
  const card = theme.surfaceColor;
  // Surfaces step away from the background: on light themes cards are white
  // (raised), on dark themes they are a lighter shade (also raised). The two
  // "sunken" tones go the other way, for chips and inset blocks.
  const sunken = dark ? shade(surface, -0.18) : tint(theme.primaryColor, 0.94);
  // A tinted fill for the "soft" surface treatment and the soft button: the
  // card colour nudged toward the accent, so it reads as related to the page
  // rather than as a grey rectangle.
  const soft = dark ? shade(surface, 0.14) : tint(theme.primaryColor, 0.9);
  const buttonText = buttonLabel(theme);
  return {
    '--site-primary': theme.primaryColor,
    '--site-primary-soft': tint(theme.primaryColor, 0.88),
    '--site-primary-strong': shade(theme.primaryColor, -0.18),
    '--site-secondary': theme.secondaryColor,
    '--site-secondary-soft': tint(theme.secondaryColor, 0.88),
    '--site-button': theme.buttonColor,
    '--site-button-hover': buttonHover(theme),
    '--site-button-text': buttonText,
    '--site-bg': surface,
    '--site-surface': card,
    '--site-surface-soft': soft,
    '--site-sunken': sunken,
    '--site-text': onSurface,
    // Muted text must stay readable: on a dark surface it is the light text
    // pulled part-way back toward the background, not a fixed grey.
    '--site-muted': dark ? mix(onSurface, surface, 0.32) : '#5f5850',
    '--site-border': theme.borderColor,
    '--site-border-strong': dark ? shade(theme.borderColor, 0.18) : shade(theme.borderColor, -0.16),
    '--site-heading-font': fontStack(theme.headingFont),
    '--site-body-font': fontStack(theme.bodyFont),
    '--site-accent-font': fontStack(theme.accentFont),
    '--site-scheme': dark ? 'dark' : 'light',
    '--site-card': card,
    '--site-card-text': onSurface,
    // Overlays sit on photography, so they are always dark and always light text.
    '--site-on-dark': '#ffffff',

    // Typography. The scale multiplies each component's own size, so a global
    // nudge does not fight the per-element rhythm the components already have.
    '--site-type-scale': String(theme.typeScale),
    '--site-body-size': String(theme.bodySize),
    '--site-heading-weight': String(theme.headingWeight),
    '--site-heading-tracking': `${theme.headingTracking}em`,
    '--site-heading-case': theme.headingCase === 'upper' ? 'uppercase' : 'none',

    // Surface finish. Each treatment is expressed as the same two variables so
    // `.site-surface` can apply any of them without a conditional per component.
    '--site-surface-shadow': surfaceShadow(theme.surfaceTreatment, dark),
    '--site-surface-border': surfaceBorder(theme.surfaceTreatment, theme.borderColor),
    '--site-surface-fill': theme.surfaceTreatment === 'soft' ? soft : card,

    // Shape. Radius is a variable rather than a class so every button and photo
    // in the tree follows one setting.
    '--site-button-radius': buttonRadius(theme.buttonShape),
    '--site-media-radius': mediaRadius(theme.mediaShape),
    '--site-card-radius': theme.surfaceTreatment === 'outlined' ? '0.375rem' : '1.25rem',

    ...statusVars(surface),
  } as React.CSSProperties;
}

/** Radius for the button shape, applied to `.site-cta` and friends. */
function buttonRadius(shape: ButtonShape): string {
  switch (shape) {
    case 'pill':
      return '999px';
    case 'square':
      return '0.25rem';
    default:
      return '0.75rem';
  }
}

function mediaRadius(shape: MediaShape): string {
  switch (shape) {
    case 'square':
      return '0px';
    case 'arch':
      // A tall rounded top: a doorway, not a pill.
      return '14rem 14rem 0.5rem 0.5rem';
    default:
      return '1rem';
  }
}

function surfaceShadow(treatment: SurfaceTreatment, dark: boolean): string {
  if (treatment === 'elevated') {
    return dark
      ? '0 1px 2px rgb(0 0 0 / 0.4), 0 12px 32px -16px rgb(0 0 0 / 0.6)'
      : '0 1px 2px rgb(34 29 24 / 0.04), 0 8px 24px -12px rgb(34 29 24 / 0.14)';
  }
  return 'none';
}

function surfaceBorder(treatment: SurfaceTreatment, borderColor: string): string {
  // `flat` and `soft` are borderless on purpose: one is a bare block, the other
  // is a tinted fill, and a hairline on either undoes the effect.
  return treatment === 'outlined' ? `1px solid ${borderColor}` : '1px solid transparent';
}

/**
 * The label colour on the button.
 *
 * Derived from the button style, because a soft or outline button has a pale
 * or transparent fill and needs the accent as its text — white text on a pale
 * fill is the classic invisible-button bug. For a solid button it is whichever
 * of black or white reads on the fill.
 */
function buttonLabel(theme: ThemeSettings): string {
  switch (theme.buttonStyle) {
    case 'soft':
      return isDark(theme.backgroundColor) ? shade(theme.buttonColor, 0.55) : shade(theme.buttonColor, -0.35);
    case 'outline':
    case 'underline':
      return isDark(theme.backgroundColor) ? shade(theme.buttonColor, 0.35) : theme.buttonColor;
    default:
      return readableOn(theme.buttonColor);
  }
}

/** Hover shifts toward the page, so it works on a light and a dark fill. */
function buttonHover(theme: ThemeSettings): string {
  switch (theme.buttonStyle) {
    case 'soft':
      return mix(theme.buttonColor, theme.backgroundColor, 0.78);
    case 'outline':
    case 'underline':
      return tint(theme.buttonColor, isDark(theme.backgroundColor) ? 0.86 : 0.92);
    default:
      return shade(theme.buttonColor, isDark(theme.buttonColor) ? 0.16 : -0.14);
  }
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
