import type { Metadata } from 'next';
import Script from 'next/script';

import './tasty-config';
import TastyStyleRegistry from './tasty-registry';
import { onest, jetbrainsMono } from './fonts';
import { APPEARANCE_SCRIPT } from './lib/appearance';

const SITE_URL = 'https://tasty.style';
const SITE_NAME = 'Tasty';
const SITE_TITLE = 'Tasty — CSS ♥ AI. You decide what wins.';
const SITE_DESCRIPTION =
  'Tasty is an AI-ready, runtime-capable styling engine for design systems. Generate CSS at build time, on the server or in the browser.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: '32x32' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: '/',
    siteName: SITE_NAME,
    type: 'website',
    images: [
      {
        url: '/home-og.png',
        width: 1200,
        height: 630,
        alt: SITE_TITLE,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ['/home-og.png'],
  },
  alternates: {
    canonical: '/',
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${onest.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        {/* Applies the appearance stored by this site or the docs before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <TastyStyleRegistry>{children}</TastyStyleRegistry>
        <Script
          src="https://umami.tenphi.me/script.js"
          crossOrigin="anonymous"
          data-website-id="ce86ad56-979e-4eb6-aaaa-6751dad7302a"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
