import type { MetadataRoute } from 'next'
import { basePath } from '../lib/site'

export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  const root = `${basePath}/`
  return {
    name: 'Course Canary',
    short_name: 'Course Canary',
    description: 'Keep your courses, deadlines and exams together in a personal planner.',
    id: root,
    start_url: root,
    scope: root,
    display: 'standalone',
    theme_color: '#FFD43B',
    background_color: '#FAFAF7',
    icons: [192, 512].map((size) => ({
      src: `${root}icon-${size}.png`,
      sizes: `${size}x${size}`,
      type: 'image/png',
      purpose: 'any',
    })),
  }
}
