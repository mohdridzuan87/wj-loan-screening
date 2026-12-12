import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'WJ Loan Screening — Car Loan Pre-Qualification',
  description: 'Malaysian car loan pre-qualification and document analyzer. Documents are processed in memory and never stored.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#c8102e' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-MY">
      <body>{children}</body>
    </html>
  );
}
