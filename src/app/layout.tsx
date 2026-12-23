import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const plusJakartaSans = localFont({
  src: '../../node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2',
  weight: '500 800',
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const robotoMono = localFont({
  src: '../../node_modules/@fontsource-variable/roboto-mono/files/roboto-mono-latin-wght-normal.woff2',
  weight: '500 700',
  variable: '--font-roboto-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#F3F6FC',
};

export const metadata: Metadata = {
  title: 'KLM Recipes — 3×5 Family Recipe Box',
  description:
    'A private offline-ready 3×5 note-card family recipe box with smart scaling, scan transcription, Cook Mode, and kitchen timers.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/favicon.png',
    apple: '/icons/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    title: 'KLM Recipes',
    statusBarStyle: 'default',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${robotoMono.variable}`}>
      <body className="min-h-screen bg-paper font-sans text-ink antialiased selection:bg-m3-primary-container selection:text-m3-on-primary-container">
        {children}
      </body>
    </html>
  );
}
