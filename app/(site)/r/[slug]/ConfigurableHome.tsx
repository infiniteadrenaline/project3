import Image from 'next/image';
import Link from 'next/link';
import { getSiteContext, formatTime } from '@/lib/site';
import { getMenu, type MenuItem } from '@/lib/menu';
import { getUpcomingEvents } from '@/lib/events-data';
import { WEEKDAYS } from '@/lib/restaurant';
import { sugarPeopleAssets, sugarPeopleGallery } from '@/lib/sugar-people-assets';

export const dynamic = 'force-dynamic';

/**
 * Sugar People storefront.
 *
 * This deliberately replaces the old configurable block/preset composition.
 * The customer-facing art direction follows the supplied 1947 reference:
 * cinematic hero, editorial story, burgundy menu, immersive feature, visit
 * details and a reservation close. All copy, photography, dishes, events,
 * hours and contact details remain tenant data; customer actions still route
 * into the existing menu, order, chat and reservation workflows.
 */
export default async function ConfigurableHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant, now, todayWeekday, hours, todayISO } = await getSiteContext(slug);
  const base = `/r/${restaurant.slug}`;
  const copy = restaurant.storefrontContent;
  const [categories, events] = await Promise.all([
    getMenu(restaurant.id),
    getUpcomingEvents(restaurant.id, todayISO, 4),
  ]);

  const allItems = categories.flatMap((category) => category.items);
  const dishes = [
    ...allItems.filter((item) => item.is_featured),
    ...allItems.filter((item) => !item.is_featured),
  ].filter((item, index, list) => list.findIndex((candidate) => candidate.id === item.id) === index).slice(0, 3);
  const heroImage = copy.heroMediaUrl || restaurant.theme.heroImageUrl || (restaurant.slug === 'sugar-people' ? sugarPeopleAssets.hero : null) || dishes.find((item) => item.image_url)?.image_url || allItems.find((item) => item.image_url)?.image_url || null;
  const storyImage = copy.storyImageUrl || (restaurant.slug === 'sugar-people' ? sugarPeopleAssets.story : null);
  const experienceImage = copy.experienceImageUrl || (restaurant.slug === 'sugar-people' ? sugarPeopleAssets.ambience : null);
  const galleryImages = copy.galleryImageUrls.trim()
    ? copy.galleryImageUrls.split(/\r?\n/).map((url) => url.trim()).filter(Boolean)
    : restaurant.slug === 'sugar-people' ? [...sugarPeopleGallery] : [];
  const todayHours = hours.find((entry) => entry.weekday === todayWeekday);
  const todayLabel = todayHours && !todayHours.is_closed && todayHours.opens_at
    ? `${formatTime(todayHours.opens_at)} – ${formatTime(todayHours.closes_at)}`
    : 'Closed today';

  return (
    <div
      className="sugar-storefront"
      style={{
        "--sugar-wine": restaurant.theme.primaryColor,
        "--sugar-wine-dark": restaurant.theme.primaryColor,
        "--sugar-gold": restaurant.theme.buttonColor,
        "--sugar-paper": restaurant.theme.backgroundColor,
        "--sugar-cream": restaurant.theme.surfaceColor,
        "--sugar-ink": restaurant.theme.textColor,
      } as React.CSSProperties}
    >
      <section id="home" className="sugar-hero">
        {copy.heroMediaType === 'video' && copy.heroMediaUrl ? (
          <video className="sugar-hero-image" autoPlay muted loop playsInline preload="metadata" aria-hidden="true">
            <source src={copy.heroMediaUrl} />
          </video>
        ) : copy.heroMediaUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={copy.heroMediaUrl} alt="" className="sugar-hero-image" />
        ) : heroImage ? (
          <Image src={heroImage} alt="" fill priority sizes="100vw" className="sugar-hero-image" />
        ) : null}
        <div className="sugar-hero-shade" />
        <div className="sugar-hero-content">
          <p className="sugar-eyebrow">{copy.heroEyebrow || [restaurant.city, restaurant.cuisine].filter(Boolean).join(' · ') || 'Good food · Good people'}</p>
          <h1><EditorialTitle value={copy.heroHeadline} fallback="A taste of|our story." /></h1>
          <div className="sugar-hero-bottom">
            <p>{copy.heroSubheadline || restaurant.tagline || restaurant.description || 'Good food, generous hospitality and a place to gather.'}</p>
            <Link href={`${base}/menu`} className="sugar-circle-link" aria-label="Explore the menu"><Arrow /></Link>
          </div>
        </div>
        {restaurant.slug === 'sugar-people' ? (
          <>
            <div className="sugar-reference-rating" aria-label="4.5 star rating">
              <div className="sugar-reference-rating-inner"><span>★★★★★</span><strong>4.5</strong><small>Guest rating</small></div>
            </div>
            <a href="#story" className="sugar-reference-scroll" aria-label="Scroll to discover"><span>Scroll</span><i /></a>
          </>
        ) : null}
        {restaurant.addressLine1 ? (
          <a className="sugar-hero-address" href={restaurant.mapsUrl ?? `${base}/reserve`} target={restaurant.mapsUrl ? '_blank' : undefined} rel={restaurant.mapsUrl ? 'noreferrer' : undefined}>
            {[restaurant.addressLine1, restaurant.city].filter(Boolean).join(' · ')}
          </a>
        ) : null}
      </section>

      <section id="story" className="sugar-story sugar-section-pad">
        <div className="sugar-story-intro">
          <p className="sugar-eyebrow sugar-gold">{copy.storyEyebrow || `A little about us · ${restaurant.city ?? 'Our neighbourhood'}`}</p>
          <h2><EditorialTitle value={copy.storyHeadline} fallback="Rooted in flavour.|Made for now." /></h2>
        </div>
        <div className="sugar-story-grid">
          <div className="sugar-story-copy">
            <p className="sugar-drop-copy">{copy.storyLead || restaurant.tagline || `Welcome to ${restaurant.name}.`}</p>
            <p>{copy.storyBody || restaurant.description || 'A place for good food, warm hospitality and the kind of conversations that make a meal memorable.'}</p>
            <Link href={`${base}/chat`} className="sugar-text-link">Discover our restaurant <Arrow /></Link>
          </div>
          <div className="sugar-story-visual">
            {storyImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={storyImage} alt={`A taste of ${restaurant.name}`} className="sugar-cover-image" />
            ) : <div className="sugar-image-placeholder" />}
            <div className="sugar-image-note">
              <span>01</span>
              <p>{copy.storyImageNote || 'Where every table has a story to tell.'}</p>
            </div>
          </div>
        </div>
      </section>

      <section id="menu" className="sugar-menu">
        <div className="sugar-menu-heading sugar-section-pad">
          <p className="sugar-eyebrow">{copy.menuEyebrow || 'From our kitchen'}</p>
          <div>
            <h2><EditorialTitle value={copy.menuHeadline} fallback="Good food,|made to be shared." /></h2>
            <p>{copy.menuDescription || 'Take a look at what is coming out of our kitchen. Find a favourite, explore the full menu and make it yours.'}</p>
          </div>
        </div>
        {dishes.length ? (
          <div className="sugar-dish-grid">
            {dishes.map((item, index) => <DishCard key={item.id} item={item} base={base} index={index} />)}
          </div>
        ) : (
          <p className="sugar-empty-menu">Our menu is being prepared. Check back soon.</p>
        )}
        <div className="sugar-menu-cta">
          <Link href={`${base}/menu`} className="sugar-button sugar-button-outline">Explore the full menu <Arrow /></Link>
          {restaurant.acceptsOrders ? <Link href={`${base}/order`} className="sugar-menu-order">Order online <Arrow /></Link> : null}
        </div>
      </section>

      <section id="experience" className="sugar-experience">
        {experienceImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={experienceImage} alt="" className="sugar-cover-image" />
        ) : null}
        <div className="sugar-experience-shade" />
        <div className="sugar-experience-content">
          <p className="sugar-eyebrow">{copy.experienceEyebrow || (events.length ? 'What is happening' : `The ${restaurant.name} experience`)}</p>
          <h2>{copy.experienceHeadline ? <EditorialTitle value={copy.experienceHeadline} fallback="Good food.|Better company." /> : events[0] ? <>{events[0].title.split(' ').slice(0, 3).join(' ')}<br /><em>{events[0].title.split(' ').slice(3).join(' ') || `at ${restaurant.name}.`}</em></> : <EditorialTitle value="" fallback="Good food.|Better company." />}</h2>
          <p>{copy.experienceBody || events[0]?.summary || restaurant.description || 'Come in, settle down and enjoy the experience. There is always room at the table.'}</p>
          <Link href={`${base}/reserve`} className="sugar-button sugar-button-light">Plan your visit <Arrow /></Link>
        </div>
        <p className="sugar-experience-index">{restaurant.name}</p>
      </section>

      {restaurant.slug === 'sugar-people' ? (
        <section id="gallery" className="sugar-reference-gallery sugar-section-pad">
          <div className="sugar-reference-gallery-heading"><p className="sugar-eyebrow sugar-gold">A taste of our world</p><h2>Inside <em>Sugar People.</em></h2></div>
          <div className="sugar-reference-gallery-grid">{galleryImages.map((src, index) => <figure key={`${src}-${index}`}><img src={src} alt={`Sugar People gallery ${index + 1}`} loading="lazy" /></figure>)}</div>
        </section>
      ) : null}

      {restaurant.slug === 'sugar-people' ? (
        <section className="sugar-reference-film sugar-section-pad">
          <div><p className="sugar-eyebrow sugar-gold">A taste of our world</p><h2>Watch the <em>experience.</em></h2></div>
          <video controls preload="metadata" poster={sugarPeopleAssets.hero} playsInline><source src={sugarPeopleAssets.video} type="video/mp4" /></video>
        </section>
      ) : null}

      <section id="visit" className="sugar-visit sugar-section-pad">
        <div>
          <p className="sugar-eyebrow sugar-gold">{copy.visitEyebrow || 'Come and visit'}</p>
          <h2><EditorialTitle value={copy.visitHeadline} fallback={`Meet us at|${restaurant.city ?? 'our place'}.`} /></h2>
        </div>
        <div className="sugar-visit-details">
          <div>
            <span>Address</span>
            <p>{[restaurant.addressLine1, restaurant.addressLine2, restaurant.city, restaurant.postalCode].filter(Boolean).map((part, index) => <span key={index}>{part}{index < [restaurant.addressLine1, restaurant.addressLine2, restaurant.city, restaurant.postalCode].filter(Boolean).length - 1 ? <br /> : null}</span>)}</p>
            {restaurant.mapsUrl ? <a className="sugar-visit-link" href={restaurant.mapsUrl} target="_blank" rel="noreferrer">Get directions ↗</a> : null}
          </div>
          <div>
            <span>Opening hours</span>
            <p>{WEEKDAYS.map((day, index) => {
              const row = hours.find((entry) => entry.weekday === index);
              return <span key={day}>{day} · {row && !row.is_closed && row.opens_at ? `${formatTime(row.opens_at)} – ${formatTime(row.closes_at)}` : 'Closed'}<br /></span>;
            })}</p>
            <small>{now.open ? 'Open now' : 'Currently closed'} · {todayLabel}</small>
          </div>
          <div>
            <span>Reservations & contact</span>
            <p>
              {restaurant.phone ? <><a href={`tel:${restaurant.phone.replace(/[^\d+]/g, '')}`}>{restaurant.phone}</a><br /></> : null}
              {restaurant.email ? <a href={`mailto:${restaurant.email}`}>Email our team</a> : null}
              {!restaurant.phone && !restaurant.email ? 'Get in touch to plan your visit.' : null}
            </p>
            <Link href={`${base}/chat`} className="sugar-visit-link">Message the team ↗</Link>
          </div>
        </div>
      </section>

      <section className="sugar-reservation-banner">
        <p className="sugar-eyebrow">{copy.reservationEyebrow || 'Your table is waiting'}</p>
        <h2><EditorialTitle value={copy.reservationHeadline} fallback="Make a little time|for good things." /></h2>
        <Link href={`${base}/reserve`} className="sugar-button sugar-button-gold">Reserve a table <Arrow /></Link>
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

function DishCard({ item, base, index }: { item: MenuItem; base: string; index: number }) {
  return (
    <Link href={`${base}/menu/${item.slug}`} className="sugar-dish-card">
      <div className="sugar-dish-image">
        {item.image_url ? <Image src={item.image_url} alt={item.name} fill sizes="(max-width: 700px) 82vw, 30vw" className="sugar-cover-image" /> : <div className="sugar-image-placeholder" />}
        <span>{String(index + 1).padStart(2, '0')}</span>
      </div>
      <h3>{item.name}</h3>
      {item.description ? <p>{item.description}</p> : null}
    </Link>
  );
}

function Arrow() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>;
}
