import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
execFileSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build', '--webpack'], {
  stdio: 'inherit',
  env: { ...process.env, NEXT_PUBLIC_DEMO_PATH: '/CourseConary' },
})

// Ship only the reviewed MV3 files. Unzipping puts manifest.json at the root.
execFileSync(
  'python3',
  [
    '-m',
    'zipfile',
    '-c',
    resolve('out/CourseConary/course-canary-extension.zip'),
    'manifest.json',
    'background.js',
    'registry.mjs',
    'visit.js',
    'popup.html',
    'popup.css',
    'popup.js',
    'icon-192.png',
    'README.md',
  ],
  { cwd: 'extension', stdio: 'inherit' },
)
