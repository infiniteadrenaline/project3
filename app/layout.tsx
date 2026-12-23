import type { Metadata, Viewport } from 'next';
import {
  Fraunces,
  Inter,
  Anton,
  Playfair_Display,
  Space_Grotesk,
  DM_Serif_Display,
  DM_Sans,
  Cormorant_Garamond,
  Montserrat,
} from 'next/font/google';
import './globals.css';
import './sugar-people-reference.css';

/*
 * The font catalogue a restaurant can pick from.
 *
 * Each family is loaded once here and exposed as a CSS variable, so a theme
 * only ever stores a key — never a URL. `next/font` self-hosts the files at
 * build time, which keeps the guest site free of a third-party request and
 * avoids the layout shift a runtime fetch would cause.
 *
 * The set is deliberately small and chosen for range, not quantity: one
 * editorial serif, one high-contrast display serif, one condensed poster face,
 * one geometric sans and one grotesque. That is enough for the five presets to
 * feel genuinely different without shipping a font picker with forty options.
 */
const display = Fraunces({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-display',
  axes: ['SOFT', 'WONK'],
});

const body = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-body',
});

const poster = Anton({
  subsets: ['latin'],
  display: 'swap',
  weight: '400',
  variable: '--font-poster',
});

const editorialSerif = Playfair_Display({
  subsets: ['latin'],
  display: 'swap',
  weight: ['500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-editorial',
});

/*
 * The reference design's body face. DM Sans at 300 is what gives the copy its
 * light, editorial texture against the Playfair display face; at 400/500 it
 * carries UI labels without thinning out.
 */
const humanistSans = DM_Sans({
  subsets: ['latin'],
  display: 'swap',
  weight: ['300', '400', '500'],
  variable: '--font-humanist',
});

const geometric = Space_Grotesk({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-geometric',
});

const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  display: 'swap',
  weight: ['300', '400', '500'],
  style: ['normal', 'italic'],
  variable: '--font-cormorant',
});

const montserrat = Montserrat({
  subsets: ['latin'],
  display: 'swap',
  weight: ['300', '400', '500', '600'],
  variable: '--font-montserrat',
});

const classicSerif = DM_Serif_Display({
  subsets: ['latin'],
  display: 'swap',
  weight: '400',
  variable: '--font-classic',
});

export const metadata: Metadata = {
  title: {
    default: 'Sugar People',
    template: '%s · Sugar People',
  },
  description: 'Customer messaging, reservations and ordering for restaurants, with one console for the floor and kitchen.',
  formatDetection: { telephone: true, address: true, email: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#fdfbf7',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const fontVars = [
    display.variable,
    body.variable,
    poster.variable,
    editorialSerif.variable,
    geometric.variable,
    classicSerif.variable,
    humanistSans.variable,
    cormorant.variable,
    montserrat.variable,
  ].join(' ');
  return (
    <html lang="en" className={fontVars}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
