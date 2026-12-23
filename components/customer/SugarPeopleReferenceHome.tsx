'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { getMenu } from '@/lib/menu';
import { sugarPeopleAssets } from '@/lib/sugar-people-assets';
import type { StorefrontContent } from '@/lib/storefront-content';
import type { ThemeSettings } from '@/lib/theme';
import { themeStyle, shade } from '@/lib/theme';

type Categories = Awaited<ReturnType<typeof getMenu>>;
type Props = {
  restaurant: {
    slug: string; name: string; city: string | null; addressLine1: string | null;
    addressLine2: string | null; postalCode: string | null; phone: string | null;
    email: string | null; mapsUrl: string | null; tagline: string | null;
    description: string | null; acceptsOrders: boolean; heroImageUrl: string | null; theme: ThemeSettings;
  };
  storefrontContent: StorefrontContent;
  categories: Categories;
  hours: { day: string; time: string }[];
  isOpen: boolean;
  todayLabel: string;
};

const reviews = [
  { initials: 'TM', name: 'Thandi Mokoena', date: '2 weeks ago · Google Review', text: "“Absolutely spectacular evening. The oxtail potjie transported me back to my grandmother's kitchen — but elevated to an art form. The ambience on Vilakazi Street is truly magical. Sugar People is a gem.”" },
  { initials: 'KN', name: 'Kabelo Ndlovu', date: '1 month ago · Google Review', text: '“We visited for a birthday dinner and were blown away. Every detail — from the plating to the service — felt intentional and luxurious. The Soweto Sunset cocktail alone is worth the trip. Highly recommend!”' },
  { initials: 'LV', name: 'Lerato Vilakazi', date: '3 weeks ago · Google Review', text: "“If you're visiting Soweto, Sugar People is absolutely non-negotiable. The culture, the food, the warmth of the staff — everything blends into something truly unforgettable. Best meal I've had in Jozi.”" },
];

const gallery = [
  { src: sugarPeopleAssets.platterWebp, label: 'Fine Dining', alt: 'Signature dining platter', size: 'large' },
  { src: sugarPeopleAssets.fish, label: 'Braai Selection', alt: 'Grilled dishes', size: '' },
  { src: sugarPeopleAssets.cocktailOne, label: 'Signature Cocktails', alt: 'Signature cocktails', size: '' },
  { src: sugarPeopleAssets.interiorTwo, label: 'Our Kitchen', alt: 'Restaurant interior', size: 'tall' },
  { src: sugarPeopleAssets.story, label: 'Plated Perfection', alt: 'South African cuisine', size: '' },
  { src: sugarPeopleAssets.ambience, label: 'The Ambience', alt: 'Restaurant ambience', size: '' },
  { src: sugarPeopleAssets.cocktail, label: 'Sweet Endings', alt: 'Dessert and drinks', size: '' },
];

const mapEmbed = 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d1789.3514645807888!2d27.902324274057058!3d-26.238840479033392!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x1e95a7dfcff66e37%3A0x30f8628b1f659761!2sSugar%20People%20On%20Vilakazi%20Street!5e0!3m2!1sen!2sza!4v1773508122838!5m2!1sen!2sza';

export function SugarPeopleReferenceHome({ restaurant, categories, hours, isOpen, todayLabel, storefrontContent }: Props) {
  const base = `/r/${restaurant.slug}`;
  const [activeCategory, setActiveCategory] = useState(categories[0]?.id ?? 'all');
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [preloading, setPreloading] = useState(true);
  const [backTop, setBackTop] = useState(false);

  const address = [restaurant.addressLine1, restaurant.addressLine2, restaurant.city, restaurant.postalCode].filter(Boolean);
  const phoneHref = restaurant.phone?.replace(/[^\d+]/g, '');
  const galleryOverrides = storefrontContent.galleryImageUrls.split(/\r?\n/).map((url) => url.trim()).filter(Boolean);
  const visibleGallery = galleryOverrides.length
    ? galleryOverrides.map((src, index) => ({
        ...(gallery[index] ?? { label: `Gallery image ${index + 1}`, alt: `Sugar People gallery image ${index + 1}`, size: '' }),
        src,
      }))
    : gallery;
  const sugarThemeStyle = {
    ...themeStyle(restaurant.theme),
    '--gold': restaurant.theme.buttonColor,
    '--gold-light': shade(restaurant.theme.buttonColor, 0.22),
    '--dark': restaurant.theme.backgroundColor,
    '--dark2': shade(restaurant.theme.backgroundColor, 0.08),
    '--dark3': shade(restaurant.theme.backgroundColor, 0.14),
    '--charcoal': restaurant.theme.surfaceColor,
    '--cream': restaurant.theme.textColor,
    '--white': restaurant.theme.textColor,
    '--black': restaurant.theme.backgroundColor,
  } as React.CSSProperties;

  useEffect(() => {
    const timer = window.setTimeout(() => setPreloading(false), 2200);
    const onScroll = () => {
      setBackTop(window.scrollY > 400);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const cursor = document.querySelector('.sugar-reference-home .cursor') as HTMLElement | null;
    const ring = document.querySelector('.sugar-reference-home .cursor-ring') as HTMLElement | null;
    let mouseX = 0, mouseY = 0, ringX = 0, ringY = 0, frame = 0;
    const onMove = (event: MouseEvent) => {
      mouseX = event.clientX; mouseY = event.clientY;
      if (cursor) { cursor.style.left = `${mouseX}px`; cursor.style.top = `${mouseY}px`; }
    };
    const animateRing = () => {
      ringX += (mouseX - ringX) * 0.12;
      ringY += (mouseY - ringY) * 0.12;
      if (ring) { ring.style.left = `${ringX}px`; ring.style.top = `${ringY}px`; }
      frame = window.requestAnimationFrame(animateRing);
    };
    const hoverables = document.querySelectorAll('.sugar-reference-home a, .sugar-reference-home button, .sugar-reference-home .menu-card, .sugar-reference-home .review-card');
    const onEnter = () => ring?.classList.add('hovered');
    const onLeave = () => ring?.classList.remove('hovered');
    if (finePointer) {
      window.addEventListener('mousemove', onMove);
      frame = window.requestAnimationFrame(animateRing);
      hoverables.forEach((element) => {
        element.addEventListener('mouseenter', onEnter);
        element.addEventListener('mouseleave', onLeave);
      });
    }
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.sugar-reference-home .reveal, .sugar-reference-home .reveal-left, .sugar-reference-home .reveal-right').forEach((element) => revealObserver.observe(element));
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('mousemove', onMove);
      window.cancelAnimationFrame(frame);
      hoverables.forEach((element) => {
        element.removeEventListener('mouseenter', onEnter);
        element.removeEventListener('mouseleave', onLeave);
      });
      revealObserver.disconnect();
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      document.querySelectorAll('.sugar-reference-home .menu-tab-content.active .menu-card.reveal').forEach((element) => element.classList.add('visible'));
    }, 50);
    return () => window.clearTimeout(timer);
  }, [activeCategory]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setLightbox(null); };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
    };
  }, [lightbox]);

  const visibleCategories = categories.filter((category) => category.items.length > 0);
  const selectedCategory = visibleCategories.find((category) => category.id === activeCategory) ?? visibleCategories[0];

  return (
    <div className="sugar-reference-home" style={sugarThemeStyle}>
      {preloading ? <div id="preloader"><div className="preloader-logo">Sugar People</div><div className="preloader-line" /><div className="preloader-sub">Vilakazi Street · Soweto</div></div> : null}
      <div className="cursor" aria-hidden="true" />
      <div className="cursor-ring" aria-hidden="true" />

      <section id="hero" className="sugar-ref-hero">
        {storefrontContent.heroMediaUrl && storefrontContent.heroMediaType === "video" ? <video className="hero-bg" src={storefrontContent.heroMediaUrl} autoPlay muted loop playsInline aria-hidden="true" /> : <div className="hero-bg" style={{ backgroundImage: `url("${storefrontContent.heroMediaUrl || restaurant.heroImageUrl || sugarPeopleAssets.hero}")` }} />}
        <div className="hero-texture" />
        <div className="hero-content">
          <p className="hero-eyebrow">Vilakazi Street · Orlando West · Soweto</p>
          <h1 className="hero-title">Sugar<em>People</em></h1>
          <div className="hero-divider" />
          <p className="hero-tagline">Experience the True Taste of Soweto</p>
          <div className="hero-cta">
            <a href="#menu" className="btn-gold"><span>View Our Menu</span></a>
            <Link href={`${base}/reserve`} className="btn-outline">Reserve a Table</Link>
          </div>
          <div className="sugar-ref-quick-actions">
            {restaurant.acceptsOrders ? <Link href={`${base}/order`}>Order online</Link> : null}
            <Link href={`${base}/chat`}>Talk to us</Link>
            <Link href={`${base}/my`}>My visits</Link>
          </div>
        </div>
        <a href="#about" className="hero-scroll"><span>Scroll</span><div className="scroll-line" /></a>
        <div className="hero-badge"><div className="hero-badge-inner"><div className="stars">★★★★★</div><div className="rating">4.5</div><div className="reviews">35 Reviews</div></div></div>
      </section>

      <div className="marquee-section"><div className="marquee-track">
        {Array.from({ length: 2 }).flatMap((_, repeat) => ['Fine Dining', 'Soweto Culture', 'Premium Cuisine', 'Vilakazi Street', 'Open Until Midnight', '4.5 ★ Google Rating'].map((item, index) => <span className="sugar-ref-marquee-pair" key={`${repeat}-${index}`}><span className="marquee-item">{item}</span><span className="marquee-dot">✦</span></span>))}
      </div></div>

      <section id="about" className="sugar-ref-about">
        <div className="about-container">
          <div className="about-text reveal-left">
            <p className="section-label">Our Story</p>
            <h2 className="section-title">Where <em>Soweto</em><br />Meets Luxury</h2>
            <div className="gold-line" />
            <p>Nestled on the iconic <strong>Vilakazi Street</strong> in Orlando West, Sugar People Soweto is more than a restaurant — it is a celebration of Soweto's vibrant soul, rich history, and the warm spirit of its people. We are proud to be part of one of the most famous streets in the world.</p>
            <p>Our culinary philosophy honours the boldness of South African flavours while weaving in refined techniques that transform every visit into an extraordinary dining experience. From sunset dinners to late-night indulgences, Sugar People is where <strong>heritage meets elegance</strong>.</p>
            <p>Our chefs draw inspiration from generations of South African cooking — braai traditions, spice routes, and township ingenuity — crafted into dishes that are as beautiful as they are delicious.</p>
            <div className="about-stats">
              <div className="stat-item reveal"><div className="stat-number">4.5</div><div className="stat-label">Google Rating</div></div>
              <div className="stat-item reveal"><div className="stat-number">35+</div><div className="stat-label">Happy Reviews</div></div>
              <div className="stat-item reveal"><div className="stat-number">12am</div><div className="stat-label">We Close Late</div></div>
            </div>
          </div>
          <div className="about-images reveal-right">
            {/* eslint-disable-next-line @next/next/no-img-element */}<img className="about-img-main" src={storefrontContent.storyImageUrl || sugarPeopleAssets.story} alt="Sugar People cuisine" />
            {/* eslint-disable-next-line @next/next/no-img-element */}<img className="about-img-accent" src={storefrontContent.aboutAccentImageUrl || sugarPeopleAssets.henny} alt="Dining experience" />
            <div className="about-gold-box" />
          </div>
        </div>
      </section>

      <section id="menu" className="sugar-ref-menu">
        <div className="menu-container">
          <div className="menu-header reveal">
            <p className="section-label">Curated Selections</p>
            <h2 className="section-title">Our <em>Signature</em> Menu</h2>
            <div className="gold-line" />
            <p className="sugar-ref-menu-intro">A journey through South African flavour, elevated with a touch of luxury</p>
          </div>
          <div className="menu-tabs reveal" role="tablist" aria-label="Menu categories">
            {visibleCategories.map((category) => <button type="button" role="tab" aria-selected={selectedCategory?.id === category.id} className={`tab-btn ${selectedCategory?.id === category.id ? 'active' : ''}`} key={category.id} onClick={() => setActiveCategory(category.id)}>{category.name}</button>)}
          </div>
          {selectedCategory ? <div className="menu-tab-content active" role="tabpanel">
            {selectedCategory.items.map((item, index) => <Link href={`${base}/menu/${item.slug}`} className="menu-card reveal" key={item.id} style={{ transitionDelay: `${Math.min(index, 5) * 0.08}s` }}>
              <div className="menu-card-img">
                {item.image_url ? <Image src={item.image_url} alt={item.name} fill sizes="(max-width: 768px) 90vw, 30vw" /> : <div className="sugar-ref-menu-placeholder" />}
                {item.is_featured ? <div className="menu-card-badge">Featured</div> : null}
              </div>
              <div className="menu-card-body"><div className="menu-card-name">{item.name}</div><div className="menu-card-desc">{item.description || 'Discover this dish and its details.'}</div><div className="menu-card-footer"><div className="menu-card-price">{(item.price_cents / 100).toLocaleString('en-ZA', { style: 'currency', currency: 'ZAR', maximumFractionDigits: 0 })}</div><div className="menu-card-tag">{selectedCategory.name}</div></div></div>
            </Link>)}
          </div> : <p className="sugar-ref-empty">Our menu is being prepared. Check back soon.</p>}
          <div className="sugar-ref-menu-actions">
            <Link href={`${base}/menu`} className="btn-gold"><span>Explore Full Menu</span></Link>
            {restaurant.acceptsOrders ? <Link href={`${base}/order`} className="btn-outline">Order Online</Link> : null}
          </div>
        </div>
      </section>

      <section id="video" className="sugar-ref-video">
        <div className="video-container">
          <div className="video-header reveal"><p className="section-label">A Taste of Our World</p><h2 className="section-title">Watch the <em>Experience</em></h2><div className="gold-line" /><p className="sugar-ref-menu-intro">Step inside Sugar People and feel the heartbeat of Soweto</p></div>
          <div className="video-wrapper reveal">
            {!videoLoaded ? <button type="button" className="video-placeholder" onClick={() => setVideoLoaded(true)}><span className="play-btn"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg></span><span className="video-caption">Play Promotional Video</span></button> : storefrontContent.experienceVideoUrl ? <video src={storefrontContent.experienceVideoUrl} controls autoPlay playsInline className="sugar-ref-video-player" /> : <video src={sugarPeopleAssets.video} controls autoPlay playsInline className="sugar-ref-video-player" />}
          </div>
        </div>
      </section>

      <section id="reviews" className="sugar-ref-reviews">
        <div className="reviews-container">
          <div className="reviews-header reveal"><p className="section-label">Guest Experiences</p><h2 className="section-title">What Our <em>Guests</em> Say</h2><div className="gold-line" /></div>
          <div className="rating-showcase reveal">
            <div className="rating-big"><div className="rating-num">4.5</div><div className="rating-stars">★★★★½</div><div className="rating-count">35 Google Reviews</div></div>
            <div className="rating-divider" />
            <div className="rating-bars">{[{ star: '5★', width: '70%' }, { star: '4★', width: '20%' }, { star: '3★', width: '7%' }, { star: '2★', width: '2%' }, { star: '1★', width: '1%' }].map((bar) => <div className="bar-row" key={bar.star}><span className="bar-label">{bar.star}</span><div className="bar-track"><div className="bar-fill" style={{ width: bar.width }} /></div></div>)}</div>
          </div>
          <div className="reviews-grid">{reviews.map((review, index) => <article className="review-card reveal" key={review.initials} style={{ transitionDelay: `${(index + 1) * 0.1}s` }}><div className="review-stars">★★★★★</div><p className="review-text">{review.text}</p><div className="review-author"><div className="review-avatar">{review.initials}</div><div><div className="review-name">{review.name}</div><div className="review-date">{review.date}</div></div></div></article>)}</div>
          <div className="google-badge sugar-ref-google-badge reveal"><span className="g-icon">🌐</span><span>Rated 4.5 on Google · 35 Reviews</span></div>
        </div>
      </section>

      <div className="parallax-quote" style={storefrontContent.experienceImageUrl ? { backgroundImage: `linear-gradient(rgba(10,10,8,.66), rgba(10,10,8,.66)), url("${storefrontContent.experienceImageUrl}")` } : undefined}><blockquote className="reveal">“In Soweto, every meal is a <em>celebration</em> — a conversation between flavour, memory, and the promise of tomorrow.”</blockquote><cite className="reveal">— Sugar People Soweto, Vilakazi Street</cite></div>

      <section id="location" className="sugar-ref-location">
        <div className="location-container">
          <div className="location-info">
            <p className="section-label reveal">Find Us</p><h2 className="section-title reveal">Visit Us on <em>Vilakazi</em> Street</h2><div className="gold-line reveal" />
            <div className="location-detail reveal"><div className="detail-icon">📍</div><div><div className="detail-title">Address</div><div className="detail-value">{address.map((line, index) => <span key={index}>{line}{index < address.length - 1 ? <br /> : null}</span>)}</div></div></div>
            <div className="location-detail reveal"><div className="detail-icon">🕐</div><div><div className="detail-title">Opening Hours</div><div className="hours-grid">{hours.map((row) => <span className="sugar-ref-hours-row" key={row.day}><span className="hours-day">{row.day}</span><span className="hours-time">{row.time}</span></span>)}</div><p className="sugar-ref-open-status">{isOpen ? 'Open now' : 'Currently closed'} · {todayLabel}</p></div></div>
            <div className="location-detail reveal"><div className="detail-icon">📞</div><div><div className="detail-title">Reservations</div><div className="detail-value">{restaurant.phone ? <a href={`tel:${phoneHref}`}>{restaurant.phone}</a> : <Link href={`${base}/reserve`}>Reserve a table online</Link>}<br /><span className="sugar-ref-contact-hint">Or use our reservation page below</span></div></div></div>
          </div>
          <div className="map-wrapper reveal-right"><iframe src={mapEmbed} width="600" height="450" style={{ border: 0 }} allowFullScreen loading="lazy" referrerPolicy="no-referrer-when-downgrade" title="Sugar People on Vilakazi Street" /><div className="map-overlay"><p>Sugar People Soweto</p><span>Vilakazi Street, Orlando West</span>{restaurant.mapsUrl ? <a href={restaurant.mapsUrl} target="_blank" rel="noreferrer">Get directions ↗</a> : null}</div></div>
        </div>
      </section>

      <section id="gallery" className="sugar-ref-gallery">
        <div className="gallery-container"><div className="gallery-header reveal"><p className="section-label">Visual Stories</p><h2 className="section-title">The Sugar People <em>Experience</em></h2><div className="gold-line" /></div>
          <div className="gallery-grid">{visibleGallery.map((item) => <button type="button" className={`gallery-item ${item.size}`} key={item.label} onClick={() => setLightbox(item.src)} aria-label={`Open ${item.label} image`}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={item.src} alt={item.alt} loading="lazy" /><span className="gallery-overlay"><span>{item.label}</span></span></button>)}</div>
        </div>
      </section>

      <section id="contact" className="sugar-ref-contact">
        <div className="contact-container">
          <div className="contact-form-wrapper"><p className="section-label reveal">Get in Touch</p><h2 className="section-title reveal">Make a <em>Reservation</em></h2><div className="gold-line reveal" />
            <p className="sugar-ref-contact-copy">Planning a visit? Use the reservation experience to choose your date, party size and available time. For anything else, our team is one message away.</p>
            <div className="sugar-ref-contact-actions"><Link href={`${base}/reserve`} className="btn-gold"><span>Reserve a Table</span></Link><Link href={`${base}/chat`} className="btn-outline">Message the Team</Link>{restaurant.acceptsOrders ? <Link href={`${base}/order`} className="btn-outline">Order Online</Link> : null}</div>
          </div>
          <div className="contact-info-panel"><p className="section-label reveal">Contact Information</p><h2 className="section-title reveal">We'd Love<br /><em>to Host You</em></h2><div className="gold-line reveal" />
            <div className="info-card reveal"><div className="info-icon">📍</div><div><div className="info-card-title">Address</div><div className="info-card-value">{address.join(', ') || 'Soweto, Gauteng'}</div></div></div>
            {restaurant.phone ? <div className="info-card reveal"><div className="info-icon">📞</div><div><div className="info-card-title">Phone</div><div className="info-card-value"><a href={`tel:${phoneHref}`}>{restaurant.phone}</a></div></div></div> : null}
            {restaurant.email ? <div className="info-card reveal"><div className="info-icon">✉️</div><div><div className="info-card-title">Email</div><div className="info-card-value"><a href={`mailto:${restaurant.email}`}>{restaurant.email}</a></div></div></div> : null}
            <div className="info-card reveal"><div className="info-icon">🕐</div><div><div className="info-card-title">Hours</div><div className="info-card-value">{hours.map((row) => <span key={row.day}><strong>{row.day}</strong><br />{row.time}<br /></span>)}</div></div></div>
          </div>
        </div>
      </section>

      <footer className="sugar-ref-footer">
        <div className="footer-top">
          <div className="footer-brand"><a href="#hero" className="nav-logo">Sugar People<span>Soweto · Vilakazi Street</span></a><p>Where culture meets cuisine. A luxury dining experience in the heart of Soweto, celebrating the vibrant spirit of Vilakazi Street.</p>
            <div className="social-links">{storefrontContent.instagramUrl ? <a className="social-link" href={storefrontContent.instagramUrl} target="_blank" rel="noreferrer" aria-label="Instagram">IG</a> : null}{storefrontContent.facebookUrl ? <a className="social-link" href={storefrontContent.facebookUrl} target="_blank" rel="noreferrer" aria-label="Facebook">f</a> : null}{storefrontContent.tiktokUrl ? <a className="social-link" href={storefrontContent.tiktokUrl} target="_blank" rel="noreferrer" aria-label="TikTok">♪</a> : null}{storefrontContent.youtubeUrl ? <a className="social-link" href={storefrontContent.youtubeUrl} target="_blank" rel="noreferrer" aria-label="YouTube">▶</a> : null}{storefrontContent.xUrl ? <a className="social-link" href={storefrontContent.xUrl} target="_blank" rel="noreferrer" aria-label="X">𝕏</a> : null}{restaurant.phone ? <a className="social-link" href={`https://wa.me/${phoneHref?.replace(/^0/, '27')}`} aria-label="WhatsApp">WA</a> : null}{restaurant.email ? <a className="social-link" href={`mailto:${restaurant.email}`} aria-label="Email">✉</a> : null}</div>
          </div>
          <div className="footer-col"><h4>Navigation</h4><ul><li><a href="#about">About Us</a></li><li><a href="#menu">Our Menu</a></li><li><a href="#video">Video Tour</a></li><li><a href="#reviews">Reviews</a></li><li><a href="#gallery">Gallery</a></li><li><a href="#contact">Contact</a></li></ul></div>
          <div className="footer-col"><h4>Guest services</h4><ul><li><Link href={`${base}/reserve`}>Reserve a table</Link></li>{restaurant.acceptsOrders ? <li><Link href={`${base}/order`}>Order online</Link></li> : null}<li><Link href={`${base}/chat`}>Chat with us</Link></li><li><Link href={`${base}/my`}>My visits</Link></li><li><Link href={`${base}/menu`}>Full menu</Link></li></ul></div>
          <div className="footer-col"><h4>Location</h4><div className="hours-mini">{address.map((line) => <span key={line}>{line}<br /></span>)}<br /><strong style={{ color: 'var(--gold)' }}>★ 4.5 on Google</strong></div></div>
        </div>
        <div className="footer-bottom"><p className="footer-copy">© {new Date().getFullYear()} {restaurant.name}. All rights reserved.</p><p className="footer-credit">A place for <span>good people.</span></p></div>
      </footer>

      {lightbox ? <div className="lightbox open" role="dialog" aria-modal="true" aria-label="Gallery image" onClick={() => setLightbox(null)}><button type="button" className="lightbox-close" onClick={() => setLightbox(null)} aria-label="Close image">✕</button>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={lightbox} alt="Sugar People gallery" onClick={(event) => event.stopPropagation()} /></div> : null}
      <button type="button" className={`back-top ${backTop ? 'visible' : ''}`} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Back to top"><svg viewBox="0 0 24 24"><path d="M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" /></svg></button>
    </div>
  );
}
