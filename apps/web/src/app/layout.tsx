import { getServerEnv } from '@portfolio/config';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export function generateMetadata(): Metadata {
  const env = getServerEnv();

  return {
    metadataBase: env.NEXT_PUBLIC_SITE_URL ? new URL(env.NEXT_PUBLIC_SITE_URL) : undefined,
    title: {
      default: env.SITE_NAME,
      template: `%s · ${env.SITE_NAME}`,
    },
    description:
      'A long-life personal portfolio: identity, education, experience, research, projects, publications, writing and achievements.',
    robots: { index: true, follow: true },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#102A72',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
