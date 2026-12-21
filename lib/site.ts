// The public demo shares an origin with other GitHub Pages projects.
export const basePath = process.env.NEXT_PUBLIC_DEMO_PATH ?? ''
export const isDemoBuild = Boolean(basePath)
