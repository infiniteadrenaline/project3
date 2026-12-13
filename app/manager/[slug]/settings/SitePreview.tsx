'use client';

import { useMemo } from 'react';
import { heroShowsPhoto, resolveHero, resolveTheme, themeStyle, type ThemeSettings } from '@/lib/theme';

export type PreviewInput = {
  name: string;
  tagline: string;
  taglineVisible: boolean;
  logoUrl: string;
  logoText: string;
  primaryColor: string;
  backgroundColor: string;
  buttonColor: string;
  headingFont: string;
  bodyFont: string;
  homeLayout: string;
  heroStyle: string;
  heroHeadline: string;
  heroSubheadline: string;
  heroImageUrl: string;
  menuLayout: string;
  menuColumns: number;
  sections: unknown;
  cuisine: string;
  city: string;
  // Expanded design system (migration 015)
  surfaceColor: string;
  textColor: string;
  borderColor: string;
  secondaryColor: string;
  accentFont: string;
  typeScale: number;
  bodySize: number;
  headingWeight: number;
  headingTracking: number;
  headingCase: string;
  surfaceTreatment: string;
  buttonStyle: string;
  buttonShape: string;
  mediaShape: string;
  navStyle: string;
  texture: string;
  sectionOrder: unknown;
  menuStyle: string;
  dishLayout: string;
  galleryStyle: string;
  featuredStyle: string;
  eventsStyle: string;
  hoursStyle: string;
  designPreset: string;
};

/**
 * A live look at the owner's website, rendered from unsaved form state.
 *
 * It deliberately reuses `resolveTheme` and `themeStyle` from lib/theme.ts —
 * the same functions the public page uses — so what the owner sees here is
 * produced by the same rules as what a guest sees. Only the markup is a
 * simplified rendition of the homepage, not a second implementation of the
 * design system.
 *
 * Nothing here is saved. Every keystroke re-renders locally, which is what
 * "preview without publishing" means: the owner experiments, then hits save.
 */
export function SitePreview({
  input,
  device,
}: {
  input: PreviewInput;
  device: 'phone' | 'desktop';
}) {
  const theme = useMemo<ThemeSettings>(
    () =>
      resolveTheme({
        name: input.name || 'Your restaurant',
        tagline: input.tagline,
        tagline_visible: input.taglineVisible,
        logo_url: input.logoUrl || null,
        logo_text: input.logoText || null,
        primary_color: input.primaryColor,
        background_color: input.backgroundColor,
        button_color: input.buttonColor,
        heading_font: input.headingFont,
        body_font: input.bodyFont,
        home_layout: input.homeLayout,
        hero_style: input.heroStyle,
        hero_headline: input.heroHeadline || null,
        hero_subheadline: input.heroSubheadline || null,
        hero_image_url: input.heroImageUrl || null,
        menu_layout: input.menuLayout,
        menu_columns: input.menuColumns,
        sections: input.sections,
        // An empty string means "derive it", which is why these pass through
        // as null rather than as an empty colour.
        surface_color: input.surfaceColor || null,
        text_color: input.textColor || null,
        border_color: input.borderColor || null,
        secondary_color: input.secondaryColor || null,
        accent_font: input.accentFont,
        type_scale: input.typeScale,
        body_size: input.bodySize,
        heading_weight: input.headingWeight,
        heading_tracking: input.headingTracking,
        heading_case: input.headingCase,
        surface_treatment: input.surfaceTreatment,
        button_style: input.buttonStyle,
        button_shape: input.buttonShape,
        media_shape: input.mediaShape,
        nav_style: input.navStyle,
        texture: input.texture,
        section_order: input.sectionOrder,
        menu_style: input.menuStyle,
        dish_layout: input.dishLayout,
        gallery_style: input.galleryStyle,
        featured_style: input.featuredStyle,
        events_style: input.eventsStyle,
        hours_style: input.hoursStyle,
        design_preset: input.designPreset,
      }),
    [input],
  );

  const headline = theme.heroHeadline?.trim() || theme.name;
  const sub = theme.heroSubheadline?.trim() || (theme.taglineVisible ? theme.tagline : null);
  const eyebrow = [input.cuisine, input.city].filter(Boolean).join(' · ');
  const textOnPrimary = themeStyle(theme)['--site-button-text' as never] as string;

  // Same resolver as the storefront, so the preview cannot promise a hero the
  // live page will not render.
  const treatment = resolveHero(theme.homeLayout, theme.heroStyle);
  const showPhoto = heroShowsPhoto(treatment) && Boolean(theme.heroImageUrl);

  return (
    <div
      className={`site-scope site-texture-${theme.texture} overflow-hidden rounded-xl border shadow-[var(--shadow-card)]`}
      style={{ ...themeStyle(theme), borderColor: 'var(--site-border)' }}
      data-preview-root
      data-home-layout={theme.homeLayout}
      data-hero-style={theme.heroStyle}
      data-menu-layout={theme.menuLayout}
      // The same attributes the live layout sets, so the preview's buttons and
      // surfaces respond to the finish the owner just chose.
      data-button-style={theme.buttonStyle}
      data-surface={theme.surfaceTreatment}
      data-media={theme.mediaShape}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-3 border-b px-4 py-2.5"
        style={{ borderColor: 'var(--site-border)', background: 'var(--site-surface)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          {theme.logoUrl ? (
            // Plain <img> in the preview: the manager page has no image
            // optimiser in front of it and this is a small, local thumbnail.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={theme.logoUrl} alt="" className="h-6 w-auto max-w-[7rem] object-contain" />
          ) : (
            <span className="truncate text-[13px] font-semibold" style={{ fontFamily: 'var(--site-heading-font)' }}>
              {theme.logoText || theme.name}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {['Menu', 'Reserve', 'Chat'].map((label) => (
            <span key={label} className="site-muted hidden text-[10px] font-medium sm:inline">
              {label}
            </span>
          ))}
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-medium"
            style={{ background: 'var(--site-button)', color: 'var(--site-button-text)' }}
          >
            Message
          </span>
        </div>
      </div>

      {/* Hero */}
      {treatment === 'split' || treatment === 'banner' ? (
        <div className={`grid gap-3 p-4 ${treatment === 'banner' ? '' : 'sm:grid-cols-2 sm:items-center'}`}>
          <div className={treatment === 'banner' ? 'order-2' : ''}>
            {eyebrow ? <p className="site-accent text-[9px] font-semibold tracking-[0.2em] uppercase">{eyebrow}</p> : null}
            <p className="mt-1 text-[22px] leading-[1.05] font-semibold">{headline}</p>
            {sub ? <p className="site-muted mt-1.5 text-[11px] leading-snug">{sub}</p> : null}
            <PreviewButtons />
          </div>
          {showPhoto ? (
            <div
              className={`overflow-hidden rounded-lg ${treatment === 'banner' ? 'aspect-[21/9] order-1' : 'aspect-[4/3]'}`}
              style={{ background: 'var(--site-primary-soft)' }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={theme.heroImageUrl!} alt="" className="size-full object-cover" />
            </div>
          ) : null}
        </div>
      ) : treatment === 'solid' ? (
        <div className="px-4 py-8" style={{ background: 'var(--site-primary)', color: textOnPrimary }}>
          {eyebrow ? <p className="text-[9px] font-semibold tracking-[0.2em] uppercase opacity-80">{eyebrow}</p> : null}
          <p className="mt-1.5 text-[24px] leading-[1.03] font-semibold">{headline}</p>
          {sub ? <p className="mt-2 max-w-[24rem] text-[11.5px] leading-snug opacity-90">{sub}</p> : null}
          <PreviewButtons />
        </div>
      ) : showPhoto ? (
        // Classic: the photograph whole, copy beneath it — no overlay, matching
        // the storefront.
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={theme.heroImageUrl!} alt="" className="aspect-[4/3] w-full object-cover sm:aspect-[21/9]" />
          <div className="px-4 pt-3 pb-1">
            {eyebrow ? <p className="site-accent text-[9px] font-semibold tracking-[0.2em] uppercase">{eyebrow}</p> : null}
            <p className="mt-1 text-[22px] leading-[1.05] font-semibold">{headline}</p>
            {sub ? <p className="site-muted mt-1.5 text-[11px] leading-snug">{sub}</p> : null}
            <PreviewButtons />
          </div>
        </div>
      ) : (
        // Classic with no image: the palette carries the hero, same as the site.
        <div className="px-4 py-8" style={{ background: 'var(--site-primary)', color: textOnPrimary }}>
          {eyebrow ? <p className="text-[9px] font-semibold tracking-[0.2em] uppercase opacity-80">{eyebrow}</p> : null}
          <p className="mt-1.5 text-[24px] leading-[1.03] font-semibold">{headline}</p>
          {sub ? <p className="mt-2 max-w-[24rem] text-[11.5px] leading-snug opacity-90">{sub}</p> : null}
          <PreviewButtons />
        </div>
      )}

      {/* Section toggles, reflected honestly: hidden means absent here too. */}
      <div className="space-y-4 px-4 py-5">
        {theme.sections.actions ? (
          <div className="grid grid-cols-3 gap-2">
            {['Message', 'Reserve', 'Order'].map((label) => (
              <div
                key={label}
                className="rounded-lg border p-2 text-center text-[9.5px] font-medium"
                style={{ borderColor: 'var(--site-border)', background: 'var(--site-surface)' }}
              >
                {label}
              </div>
            ))}
          </div>
        ) : null}

        {theme.sections.featured ? (
          <div>
            <p className="text-[13px] font-semibold">From the kitchen</p>
            <div
              className={`mt-2 grid gap-2 ${
                theme.menuLayout === 'grid' ? 'grid-cols-2' : theme.menuLayout === 'compact' ? 'grid-cols-1' : 'grid-cols-3'
              }`}
            >
              {[0, 1, 2].slice(0, theme.menuLayout === 'compact' ? 3 : theme.menuColumns + 1).map((index) => (
                <div
                  key={index}
                  className="overflow-hidden rounded-lg border"
                  style={{ borderColor: 'var(--site-border)', background: 'var(--site-surface)' }}
                >
                  {theme.menuLayout !== 'compact' ? (
                    <div className="aspect-[4/3]" style={{ background: 'var(--site-primary-soft)' }} />
                  ) : null}
                  <div className="p-1.5">
                    <div className="h-1.5 w-3/4 rounded-full" style={{ background: 'var(--site-border)' }} />
                    <div className="mt-1 h-1.5 w-1/2 rounded-full opacity-60" style={{ background: 'var(--site-border)' }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {theme.sections.about ? (
          <div>
            <p className="text-[13px] font-semibold">The room</p>
            <div className="mt-1.5 space-y-1">
              <div className="h-1.5 w-full rounded-full opacity-40" style={{ background: 'var(--site-border)' }} />
              <div className="h-1.5 w-5/6 rounded-full opacity-40" style={{ background: 'var(--site-border)' }} />
            </div>
          </div>
        ) : null}

        {theme.sections.hours ? (
          <div
            className="rounded-lg border p-2.5"
            style={{ borderColor: 'var(--site-border)', background: 'var(--site-surface)' }}
          >
            <p className="text-[10px] font-semibold tracking-wide uppercase">Today</p>
            <p className="mt-0.5 text-[11px] font-medium">5pm – 10pm</p>
          </div>
        ) : null}

        {theme.sections.dineIn ? (
          <div
            className="rounded-lg px-3 py-3 text-center"
            style={{ background: 'var(--site-text)', color: 'var(--site-bg)' }}
          >
            <p className="text-[11px] font-semibold">Already seated?</p>
            <p className="mt-0.5 text-[9.5px] opacity-80">Order another round from your table.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PreviewButtons() {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      <span
        className="rounded-md px-2.5 py-1 text-[9.5px] font-semibold"
        style={{ background: 'var(--site-button)', color: 'var(--site-button-text)' }}
      >
        Message us
      </span>
      <span className="rounded-md bg-white/20 px-2.5 py-1 text-[9.5px] font-semibold ring-1 ring-white/30">
        Reserve a table
      </span>
    </div>
  );
}
