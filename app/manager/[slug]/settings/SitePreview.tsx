'use client';

import { useMemo } from 'react';
import { resolveTheme, themeStyle, shade, type ThemeSettings } from '@/lib/theme';
import type { StorefrontContent } from '@/lib/storefront-content';
import { sugarPeopleAssets, sugarPeopleGallery } from '@/lib/sugar-people-assets';

export type PreviewInput = {
  name: string;
  tagline: string;
  description: string;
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
  storefrontContent: StorefrontContent;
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

export function SitePreview({ input, device }: { input: PreviewInput; device: 'phone' | 'desktop' }) {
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

  const copy = input.storefrontContent;
  const isSugarPeople = input.name.trim().toLowerCase() === 'sugar people';
  const heroHeadline = copy.heroHeadline || theme.heroHeadline || 'A taste of|our story.';
  const heroSubheadline = copy.heroSubheadline || theme.heroSubheadline || input.tagline || 'Good food, generous hospitality and a place to gather.';
  const vars = {
    ...themeStyle(theme),
    '--sugar-wine': input.primaryColor,
    '--sugar-wine-dark': input.primaryColor,
    '--sugar-gold': input.buttonColor,
    '--sugar-paper': input.backgroundColor,
    '--sugar-cream': input.surfaceColor || input.backgroundColor,
    '--sugar-ink': input.textColor || '#181714',
    '--gold': theme.buttonColor,
    '--gold-light': shade(theme.buttonColor, 0.22),
    '--dark': theme.backgroundColor,
    '--dark2': shade(theme.backgroundColor, 0.08),
    '--dark3': shade(theme.backgroundColor, 0.14),
    '--charcoal': theme.surfaceColor,
    '--cream': theme.textColor,
    '--white': theme.textColor,
    '--black': theme.backgroundColor,
  } as React.CSSProperties;

  return (
    <div
      className="sugar-storefront overflow-hidden border"
      style={vars}
      data-preview-root
      data-preview-device={device}
    >
      <header className="absolute z-10 flex w-full items-center justify-between gap-3 px-5 py-4 text-white">
        <span className="sugar-wordmark">
          {theme.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={theme.logoUrl} alt="" className="h-7 max-w-28 object-contain" />
          ) : theme.logoText || theme.name}
        </span>
        <span className="text-[8px] tracking-[.16em] uppercase">Menu　 Visit　 Reserve</span>
      </header>

      <section className="sugar-hero" style={{ minHeight: device === 'phone' ? 440 : 500, height: 'auto' }}>
        {copy.heroMediaType === 'video' && copy.heroMediaUrl ? (
          <video src={copy.heroMediaUrl} autoPlay muted loop playsInline className="sugar-hero-image" />
        ) : copy.heroMediaUrl || theme.heroImageUrl || (isSugarPeople ? sugarPeopleAssets.hero : '') ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={copy.heroMediaUrl || theme.heroImageUrl || (isSugarPeople ? sugarPeopleAssets.hero : '')} alt="" className="sugar-hero-image" />
        ) : <div className="sugar-image-placeholder absolute inset-0 -z-10" />}
        <div className="sugar-hero-shade" />\n        <div className="sugar-reference-rating" aria-label="Rating preview"><div className="sugar-reference-rating-inner"><span>★★★★★</span><strong>4.5</strong><small>Guest rating</small></div></div>\n        <div className="sugar-reference-scroll"><span>Scroll</span><i /></div>
        <div className="sugar-hero-content" style={{ marginInline: 24, paddingTop: device === 'phone' ? 190 : 230, paddingBottom: 30 }}>
          <p className="sugar-eyebrow">{copy.heroEyebrow || [input.city, input.cuisine].filter(Boolean).join(' · ') || 'Good food · Good people'}</p>
          <h1 style={{ fontSize: device === 'phone' ? 43 : 62 }}><EditorialTitle value={heroHeadline} fallback="A taste of|our story." /></h1>
          <div className="sugar-hero-bottom" style={{ marginTop: 22, gap: 14 }}>
            <p style={{ fontSize: 11 }}>{heroSubheadline}</p>
            <span className="sugar-circle-link" style={{ width: 34, height: 34, flexBasis: 34 }}>↗</span>
          </div>
        </div>
      </section>

      <div className="sugar-reference-tape"><div className="sugar-reference-tape-track"><span>Fine Dining　✦　Soweto Culture　✦　Premium Cuisine　✦　Vilakazi Street　✦　Sugar People　✦　</span><span>Fine Dining　✦　Soweto Culture　✦　Premium Cuisine　✦　Vilakazi Street　✦　Sugar People　✦　</span></div></div>\n\n      <section className="sugar-story sugar-section-pad" style={{ padding: '48px 24px' }}>
        <p className="sugar-eyebrow sugar-gold">{copy.storyEyebrow || `A little about us · ${input.city || 'Our neighbourhood'}`}</p>
        <h2 style={{ fontSize: 42 }}><EditorialTitle value={copy.storyHeadline} fallback="Rooted in flavour.|Made for now." /></h2>
        <div className="sugar-story-grid" style={{ gridTemplateColumns: '1fr', gap: 24, marginTop: 28 }}>
          <div className="sugar-story-copy" style={{ paddingBottom: 0 }}>
            <p className="sugar-drop-copy">{copy.storyLead || input.tagline || `Welcome to ${input.name}.`}</p>
            <p>{copy.storyBody || input.description || 'A place for good food, warm hospitality and the kind of conversations that make a meal memorable.'}</p>
          </div>
          <div className="sugar-story-visual" style={{ minHeight: 170, aspectRatio: '16/9' }}>
            {copy.storyImageUrl || isSugarPeople ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={copy.storyImageUrl || sugarPeopleAssets.story} alt="" className="sugar-cover-image absolute inset-0 size-full object-cover" />
            ) : <div className="sugar-image-placeholder" />}
            <div className="sugar-image-note" style={{ right: 0, bottom: 0, maxWidth: 'calc(100% - 16px)', padding: 14 }}>
              <span>01</span><p>{copy.storyImageNote || 'Where every table has a story to tell.'}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="sugar-menu" style={{ padding: '45px 20px' }}>
        <div className="sugar-menu-heading" style={{ display: 'block', padding: '0 4px 28px' }}>
          <p className="sugar-eyebrow">{copy.menuEyebrow || 'From our kitchen'}</p>
          <h2 style={{ fontSize: 42 }}><EditorialTitle value={copy.menuHeadline} fallback="Good food,|made to be shared." /></h2>
          <p style={{ marginTop: 12 }}>{copy.menuDescription || 'Take a look at what is coming out of our kitchen. Find a favourite, explore the full menu and make it yours.'}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[0, 1].map((item) => (
            <div key={item}>
              <div className="aspect-[4/5] bg-white/10" />
              <div className="mt-3 h-2 w-3/4 bg-white/35" />
              <div className="mt-2 h-1.5 w-1/2 bg-white/20" />
            </div>
          ))}
        </div>
        <p className="mt-7 text-center text-[9px] tracking-[.15em] uppercase">Explore the full menu　↗</p>
      </section>

      <section className="sugar-experience" style={{ minHeight: 300 }}>
        {copy.experienceVideoUrl ? (
          <video src={copy.experienceVideoUrl} autoPlay muted loop playsInline className="sugar-cover-image absolute inset-0 -z-10 size-full object-cover" />
        ) : copy.experienceImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={copy.experienceImageUrl || sugarPeopleAssets.ambience} alt="" className="sugar-cover-image absolute inset-0 -z-10 size-full object-cover" />
        ) : null}
        <div className="sugar-experience-shade" />
        <div className="sugar-experience-content" style={{ width: 'auto', margin: '0 24px', padding: '48px 0' }}>
          <p className="sugar-eyebrow">{copy.experienceEyebrow || `The ${input.name} experience`}</p>
          <h2 style={{ fontSize: 44 }}><EditorialTitle value={copy.experienceHeadline} fallback="Good food.|Better company." /></h2>
          <p>{copy.experienceBody || input.description || 'Come in, settle down and enjoy the experience. There is always room at the table.'}</p>
        </div>
      </section>

      {isSugarPeople ? (
        <section className="sugar-reference-gallery sugar-section-pad" style={{ padding: '40px 20px' }}>
          <div className="sugar-reference-gallery-heading"><p className="sugar-eyebrow sugar-gold">A taste of our world</p><h2>Inside <em>Sugar People.</em></h2></div>
          <div className="sugar-reference-gallery-grid">{(copy.galleryImageUrls.trim() ? copy.galleryImageUrls.split(/\r?\n/).map((url) => url.trim()).filter(Boolean) : [...sugarPeopleGallery]).map((src, index) => <figure key={src + index}><img src={src} alt="" loading="lazy" /></figure>)}</div>
        </section>
      ) : null}

      <section className="sugar-visit sugar-section-pad" style={{ display: 'block', padding: '48px 24px' }}>
        <p className="sugar-eyebrow sugar-gold">{copy.visitEyebrow || 'Come and visit'}</p>
        <h2 style={{ fontSize: 42 }}><EditorialTitle value={copy.visitHeadline} fallback={`Meet us at|${input.city || 'our place'}.`} /></h2>
        <div className="mt-6 border-t border-black/15 pt-4 text-[11px] leading-relaxed">
          {input.city || 'Your city'}<br />Opening hours · Reservations & contact
        </div>
      </section>

      <section className="sugar-reservation-banner" style={{ padding: '48px 18px' }}>
        <p className="sugar-eyebrow">{copy.reservationEyebrow || 'Your table is waiting'}</p>
        <h2 style={{ fontSize: 42 }}><EditorialTitle value={copy.reservationHeadline} fallback="Make a little time|for good things." /></h2>
        <span className="sugar-button sugar-button-gold">Reserve a table　↗</span>
      </section>
      <section className="sugar-preview-socials" style={{ padding: '18px 20px', display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 14, background: 'var(--dark)', color: 'var(--cream)' }}>
        {([
          ['Instagram', copy.instagramUrl],
          ['Facebook', copy.facebookUrl],
          ['TikTok', copy.tiktokUrl],
          ['YouTube', copy.youtubeUrl],
          ['X', copy.xUrl],
        ] as const).filter(([, url]) => Boolean(url)).map(([label, url]) => <span key={label} style={{ fontSize: 9, letterSpacing: '.12em', textTransform: 'uppercase' }}>{label} ↗</span>)}
      </section>
    </div>
  );
}

function EditorialTitle({ value, fallback }: { value: string; fallback: string }) {
  const title = value.trim() || fallback;
  const parts = title.split('|');
  if (parts.length < 2) return <>{title}</>;
  return <>{parts[0].trim()}<br /><em>{parts.slice(1).join('|').trim()}</em></>;
}
