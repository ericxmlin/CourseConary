import type { CSSProperties } from 'react'
import { basePath, isDemoBuild } from '../lib/site'
import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/nunito-sans/index.css'
import '@fontsource-variable/nunito/index.css'
import './globals.css'

export const metadata: Metadata = {
  title: isDemoBuild ? 'Course Canary · Interactive Demo' : 'Course Canary',
  referrer: 'no-referrer',
  description: 'Your classes, assignments, exams and deadlines in one personal planner.',
  icons: { icon: basePath + '/icon-192.png', apple: basePath + '/icon-192.png' },
}

export const viewport: Viewport = { themeColor: '#FFD43B' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ '--campus': 'url(' + basePath + '/campus.svg)' } as CSSProperties}>{children}</body>
    </html>
  )
}
