import { getSiteContext, formatTime } from '@/lib/site';
import { getMenu } from '@/lib/menu';
import { WEEKDAYS } from '@/lib/restaurant';
import { SugarPeopleReferenceHome } from '@/components/customer/SugarPeopleReferenceHome';

export const dynamic = 'force-dynamic';

export default async function HomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { restaurant, now, todayWeekday, hours } = await getSiteContext(slug);
  const categories = await getMenu(restaurant.id);
  const displayHours = WEEKDAYS.map((day, weekday) => {
    const row = hours.find((entry) => entry.weekday === weekday);
    return {
      day,
      time: row && !row.is_closed && row.opens_at
        ? `${formatTime(row.opens_at)} – ${formatTime(row.closes_at)}`
        : 'Closed',
    };
  });
  const today = hours.find((entry) => entry.weekday === todayWeekday);
  const todayLabel = today && !today.is_closed && today.opens_at
    ? `${formatTime(today.opens_at)} – ${formatTime(today.closes_at)}`
    : 'Closed today';

  if (restaurant.slug === 'sugar-people') {
    return (
      <SugarPeopleReferenceHome
        restaurant={{
          slug: restaurant.slug,
          name: restaurant.name,
          city: restaurant.city,
          addressLine1: restaurant.addressLine1,
          addressLine2: restaurant.addressLine2,
          postalCode: restaurant.postalCode,
          phone: restaurant.phone,
          email: restaurant.email,
          mapsUrl: restaurant.mapsUrl,
          tagline: restaurant.tagline,
          description: restaurant.description,
          acceptsOrders: restaurant.acceptsOrders,
          heroImageUrl: restaurant.heroImageUrl,
          theme: restaurant.theme,
        }}
        storefrontContent={restaurant.storefrontContent}
        categories={categories}
        hours={displayHours}
        isOpen={now.open}
        todayLabel={todayLabel}
      />
    );
  }

  // Other restaurants continue to use their configurable Project3 storefront.
  const { default: ConfigurableHome } = await import('./ConfigurableHome');
  return <ConfigurableHome params={Promise.resolve({ slug })} />;
}
