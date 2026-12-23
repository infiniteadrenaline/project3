export const DEFAULT_STOREFRONT_CONTENT = {
  heroEyebrow: '',
  heroHeadline: '',
  heroSubheadline: '',
  heroMediaUrl: '',
  heroMediaType: 'image',
  storyImageUrl: '',
  aboutAccentImageUrl: '',
  experienceImageUrl: '',
  experienceVideoUrl: '',
  galleryImageUrls: '',
  instagramUrl: '',
  facebookUrl: '',
  tiktokUrl: '',
  youtubeUrl: '',
  xUrl: '',
  menuPageImageUrl: '',
  reservePageImageUrl: '',
  orderPageImageUrl: '',
  chatPageImageUrl: '',
  visitsPageImageUrl: '',
  storyEyebrow: '',
  storyHeadline: '',
  storyLead: '',
  storyBody: '',
  storyImageNote: '',
  menuEyebrow: '',
  menuHeadline: '',
  menuDescription: '',
  experienceEyebrow: '',
  experienceHeadline: '',
  experienceBody: '',
  visitEyebrow: '',
  visitHeadline: '',
  reservationEyebrow: '',
  reservationHeadline: '',
} as const;

export type StorefrontContent = Omit<Record<keyof typeof DEFAULT_STOREFRONT_CONTENT, string>, 'heroMediaType'> & { heroMediaType: 'image' | 'video' };

export function resolveStorefrontContent(raw: unknown): StorefrontContent {
  const result: StorefrontContent = { ...DEFAULT_STOREFRONT_CONTENT };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  for (const key of Object.keys(result) as Array<keyof StorefrontContent>) {
    const value = (raw as Record<string, unknown>)[key];
    if (key === 'heroMediaType') result[key] = value === 'video' ? 'video' : 'image';
    else if (typeof value === 'string') result[key] = value;
  }
  return result;
}
