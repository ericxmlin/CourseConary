import dns from 'node:dns/promises'
import https from 'node:https'
import { isIP } from 'node:net'
import type { IncomingMessage } from 'node:http'
import ipaddr from 'ipaddr.js'

export type Download = {
  body: Buffer
  url: string
  type: string
  etag?: string
  modified?: string
  unchanged?: boolean
}
type Validators = Pick<Download, 'etag' | 'modified'>
const media = {
  calendar: ['text/calendar', 'application/ics', 'text/plain', 'application/octet-stream'],
  website: [
    'text/html',
    'text/plain',
    'application/xhtml+xml',
    'application/json',
    'application/ld+json',
  ],
  syllabus: ['application/pdf', 'text/html', 'text/plain', 'application/xhtml+xml'],
}
const limits = { calendar: 5, website: 2, syllabus: 10 }
type Kind = keyof typeof limits

// Only these fixed messages may leave the downloader. Transport errors and URLs
// can contain a private calendar credential.
export class PublicFetchError extends Error {
  constructor(
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message)
  }
}

function destination(value: string, kind: Kind, base?: URL) {
  if (typeof value !== 'string' || value.length > 4096 || /[\r\n\\]/.test(value)) {
    throw new PublicFetchError('Invalid source URL.')
  }
  const input = !base && kind === 'calendar' ? value.replace(/^webcal:\/\//i, 'https://') : value
  if (!URL.canParse(input, base)) throw new PublicFetchError('Invalid source URL.')
  const url = new URL(input, base)
  const name = url.hostname
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !name.includes('.') ||
    isIP(name) ||
    !/^[a-z0-9.-]+$/.test(name) ||
    /(?:^|\.)(?:localhost|internal|local|home\.arpa|gradescope\.(?:com|ca|eu|com\.au))$/.test(
      name,
    ) ||
    name.endsWith('.') ||
    (base && url.origin !== base.origin)
  ) {
    throw new PublicFetchError(
      'Use a permitted public HTTPS site. Cross-site redirects are unavailable.',
    )
  }
  if (
    kind !== 'calendar' &&
    (/\/feeds\/calendars?\b|\.ics$/i.test(url.pathname) ||
      [...url.searchParams.keys()].some((k) =>
        /token|secret|password|signature|access_key|api_key/i.test(k),
      ))
  ) {
    throw new PublicFetchError(
      'Keep private links out of public pages. Use a calendar subscription instead.',
    )
  }
  url.hash = ''
  return url
}

function publicAddress(value: string) {
  const ip = ipaddr.parse(value)
  // Reject special ranges (including mapped IPv4 and transition networks)
  // and the platform virtual IP used by Azure.
  return (
    ip.range() === 'unicast' &&
    value !== '168.63.129.16' &&
    (ip.kind() === 'ipv4' || ip.toByteArray()[0] >> 5 === 1)
  )
}

async function request(url: URL, kind: Kind, prior: Validators, signal: AbortSignal) {
  const addresses = await dns.lookup(url.hostname, { all: true })
  signal.throwIfAborted()
  if (!addresses.length || addresses.some(({ address }) => !publicAddress(address))) {
    throw new PublicFetchError('This host does not resolve exclusively to public addresses.')
  }
  const headers: Record<string, string> = {
    Host: url.hostname,
    Accept: media[kind].join(', '),
    'Accept-Encoding': 'identity',
  }
  if (prior.etag) headers['If-None-Match'] = prior.etag
  if (prior.modified) headers['If-Modified-Since'] = prior.modified

  // Pin the validated IP for this connection. TLS and Host still use the DNS name.
  return new Promise<IncomingMessage>((resolve, reject) => {
    https
      .get(
        {
          hostname: addresses[0].address,
          servername: url.hostname,
          path: url.pathname + url.search,
          headers,
          signal,
          agent: false,
          rejectUnauthorized: true,
        },
        resolve,
      )
      .on('error', reject)
  })
}

function retrySeconds(value?: string) {
  if (!value) return undefined
  const seconds = /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - Date.now()) / 1000)
  return Number.isFinite(seconds) ? Math.max(1, seconds) : undefined
}

async function read(response: IncomingMessage, kind: Kind, type: string) {
  const max = limits[kind] * 1024 * 1024
  if (
    !media[kind].includes(type) ||
    (response.headers['content-encoding'] || 'identity') !== 'identity'
  ) {
    throw new PublicFetchError('Unsupported source format. Try a file import or manual entry.')
  }
  const chunks: Buffer[] = []
  let size = 0
  const length = response.headers['content-length']
  if (Number(length) > max) throw new PublicFetchError('Source exceeds the download size limit.')
  for await (const chunk of response) {
    size += chunk.length
    if (size > max) throw new PublicFetchError('Source exceeds the download size limit.')
    chunks.push(chunk)
  }
  if (!size || !response.complete || (length !== undefined && Number(length) !== size)) {
    throw new PublicFetchError('Empty or incomplete source. Try again later.')
  }
  const body = Buffer.concat(chunks)
  if (type === 'application/pdf') {
    if (body.toString('ascii', 0, 5) !== '%PDF-') throw new PublicFetchError('Invalid PDF.')
  } else {
    const text = body.toString('utf8').trim()
    if (
      kind === 'calendar' &&
      (!/^BEGIN:VCALENDAR\s/i.test(text) || !/\sEND:VCALENDAR$/i.test(text))
    ) {
      throw new PublicFetchError('Expected a complete calendar. Check your subscription URL.')
    }
    if (
      kind !== 'calendar' &&
      (/<input\b[^>]*type\s*=\s*["']?password\b/i.test(text) ||
        /<(?:title|h1)\b[^>]*>[^<]{0,100}\b(?:log ?in|sign ?in|authentication required|access denied)\b/i.test(
          text,
        ))
    ) {
      throw new PublicFetchError(
        'This page requires access. Upload a local copy or enter details manually.',
      )
    }
  }
  return body
}

async function follow(
  value: string,
  kind: Kind,
  prior: Validators,
  signal: AbortSignal,
): Promise<Download> {
  let url = destination(value, kind)
  for (let hop = 0; hop <= 4; hop++) {
    const response = await request(url, kind, prior, signal)
    try {
      const { statusCode, headers } = response
      if ([301, 302, 303, 307, 308].includes(statusCode ?? 0) && headers.location) {
        url = destination(headers.location, kind, url)
        continue
      }
      if (statusCode === 304 && (prior.etag || prior.modified)) {
        return {
          url: url.href,
          body: Buffer.alloc(0),
          type: '',
          unchanged: true,
          etag: prior.etag,
          modified: prior.modified,
        }
      }
      if (statusCode !== 200 || headers['content-range']) {
        const limited = statusCode === 429 || statusCode === 503
        throw new PublicFetchError(
          limited
            ? 'Service busy. Retry later.'
            : 'Source unavailable or incomplete. Check access or import a local file.',
          limited ? retrySeconds(headers['retry-after']) : undefined,
        )
      }
      const type = (headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
      const body = await read(response, kind, type)
      return { body, type, url: url.href, etag: headers.etag, modified: headers['last-modified'] }
    } finally {
      response.destroy()
    }
  }
  throw new PublicFetchError('Too many redirects. Use the final public URL.')
}

export async function download(url: string, kind: Kind, prior: Validators = {}): Promise<Download> {
  // One deadline for DNS, all redirects, headers and streamed bytes together.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)
  try {
    const timeout = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () =>
        reject(new PublicFetchError('Source timed out.')),
      )
    })
    return await Promise.race([follow(url, kind, prior, controller.signal), timeout])
  } catch (error) {
    if (error instanceof PublicFetchError) throw error
    throw new PublicFetchError('Unable to read this source securely. Try again later.')
  } finally {
    clearTimeout(timer)
  }
}
