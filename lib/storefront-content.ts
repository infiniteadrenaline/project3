export const DEFAULT_STOREFRONT_CONTENT = {
  heroEyebrow: '',
  heroHeadline: '',
  heroSubheadline: '',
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

export type StorefrontContent = Record<keyof typeof DEFAULT_STOREFRONT_CONTENT, string>;

export function resolveStorefrontContent(raw: unknown): StorefrontContent {
  const result: StorefrontContent = { ...DEFAULT_STOREFRONT_CONTENT };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  for (const key of Object.keys(result) as Array<keyof StorefrontContent>) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === 'string') result[key] = value;
  }
  return result;
}
