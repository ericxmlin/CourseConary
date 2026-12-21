import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/nunito-sans/index.css'
import '@fontsource-variable/nunito/index.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'Course Canary',
  description: 'Your classes, assignments, exams and deadlines in one personal planner.',
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
}

export const viewport: Viewport = { themeColor: '#FFD43B' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
