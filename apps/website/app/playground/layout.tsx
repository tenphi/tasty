import type { Metadata, Viewport } from 'next';
import Header from '@/app/components/Header';

const TITLE = 'Playground — Tasty';
const DESCRIPTION =
  'Interactive playground for Tasty — write styled React components and see live CSS output.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  // Next.js takes each of these whole from the root layout otherwise.
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/playground',
    siteName: 'Tasty',
    type: 'website',
    images: ['/home-og.png'],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: ['/home-og.png'],
  },
  alternates: {
    canonical: '/playground',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function PlaygroundLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-playground="">
      <Header />
      {children}
    </div>
  );
}
