import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Data } from '../lib/types'

export type Account = {
  id: string
  username: string
  data: Data
  revision: number
  private: Record<string, unknown>
}

// Only explicitly public messages can cross the API boundary.
export class PublicError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}

const invalidLogin = () => new PublicError('Check your username and password.', 401)
export const signedOut = () => new PublicError('Sign in again to continue.', 401)
export const stale = () =>
  new PublicError(
    'This planner changed in another tab or device. Reload to see the latest data.',
    409,
  )
export const sessionSeconds = 12 * 60 * 60
export const digest = (token: string) => createHash('sha256').update(token).digest('hex')

function derivePassword(password: string, salt: Uint8Array) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, result) => (error ? reject(error) : resolve(result)),
    )
  })
}

function usernameFor(value: string) {
  const name = value.trim().toLowerCase()
  if (!/^[a-z0-9._+@-]{3,80}$/.test(name))
    throw new PublicError('Use 3–80 letters, digits or . _ + @ - for your username.')
  return name
}

export class Store {
  private readonly db: DatabaseSync
  private readonly master: Buffer

  constructor(
    file = process.env.CANARY_DB || '.canary/planner.sqlite',
    secret = process.env.CANARY_SECRET,
  ) {
    if (!secret || !/^[a-f0-9]{64}$/i.test(secret))
      throw new Error('Set CANARY_SECRET to a random 32-byte key encoded as 64 hex characters.')
    this.master = Buffer.from(secret, 'hex')
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA foreign_keys=ON;
      PRAGMA journal_mode=WAL;
      PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS encryption_config (
        version INTEGER PRIMARY KEY, verifier TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY, alias TEXT UNIQUE NOT NULL, salt BLOB NOT NULL,
        proof BLOB NOT NULL, revision INTEGER NOT NULL, envelope BLOB NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (
        hash TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        expires INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
      CREATE TABLE IF NOT EXISTS leases (
        owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        source TEXT NOT NULL, holder TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(owner,source)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS attempts (
        bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, count INTEGER NOT NULL
      ) STRICT;
    `)
    // Do not silently create a second namespace of users after a key mix-up.
    const verifier = createHmac('sha256', this.master)
      .update('course-canary/key-check/v1')
      .digest('hex')
    this.db
      .prepare('INSERT OR IGNORE INTO encryption_config(version, verifier) VALUES(1, ?)')
      .run(verifier)
    if (
      this.db.prepare('SELECT verifier FROM encryption_config WHERE version=1').get()?.verifier !==
      verifier
    ) {
      this.close()
      throw new Error('CANARY_SECRET does not match the encrypted planner database.')
    }
  }

  // Short leases coordinate checks between the HTTP process and a standalone worker.
  claim(owner: string, source: string) {
    const holder = randomUUID()
    const now = Date.now()
    const claimed = this.db
      .prepare(
        `
      INSERT INTO leases(owner,source,holder,expires) VALUES(?,?,?,?)
      ON CONFLICT(owner,source) DO UPDATE SET holder=excluded.holder,expires=excluded.expires
      WHERE leases.expires<=?`,
      )
      .run(owner, source, holder, now + 300000, now)
    if (!claimed.changes) return
    return () =>
      this.db
        .prepare('DELETE FROM leases WHERE owner=? AND source=? AND holder=?')
        .run(owner, source, holder)
  }

  close() {
    this.db.close()
    this.master.fill(0)
  }

  private alias(name: string) {
    return createHmac('sha256', this.master)
      .update('login:' + name)
      .digest('hex')
  }

  // Bind the encrypted record to one immutable owner and revision. The server
  // key lives outside SQLite. Neither a plaintext username nor a session cookie
  // is needed for database lookups.
  private recordKey(id: string) {
    return Buffer.from(hkdfSync('sha256', this.master, id, 'course-canary/account/v1', 32))
  }

  private seal(account: Account, revision: number) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.recordKey(account.id), iv)
    cipher.setAAD(Buffer.from(account.id + ':' + revision))
    const body = cipher.update(
      JSON.stringify({
        username: account.username,
        data: account.data,
        private: account.private,
      }),
    )
    return Buffer.concat([iv, body, cipher.final(), cipher.getAuthTag()])
  }

  get(id: string): Account {
    const row = this.db.prepare('SELECT revision, envelope FROM accounts WHERE id=?').get(id)
    if (!row) throw signedOut()
    const revision = Number(row.revision)
    const bytes = Buffer.from(row.envelope as Uint8Array)
    const cipher = createDecipheriv('aes-256-gcm', this.recordKey(id), bytes.subarray(0, 12))
    cipher.setAAD(Buffer.from(id + ':' + revision))
    cipher.setAuthTag(bytes.subarray(-16))
    const plain = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()])
    return { ...JSON.parse(plain.toString('utf8')), id, revision }
  }

  ids(): string[] {
    return this.db
      .prepare('SELECT id FROM accounts')
      .all()
      .map((row) => String(row.id))
  }

  save(account: Account) {
    const updated = this.db
      .prepare(
        `
      UPDATE accounts SET revision=revision+1, envelope=? WHERE id=? AND revision=?
    `,
      )
      .run(this.seal(account, account.revision + 1), account.id, account.revision)
    if (!updated.changes) throw stale()
    account.revision++
  }

  async create(name: string, password: string): Promise<Account> {
    const username = usernameFor(name)
    if (password.length < 12 || password.length > 256)
      throw new PublicError('Choose a new planner password with 12–256 characters.')
    const account: Account = {
      id: randomUUID(),
      username,
      revision: 1,
      private: {},
      data: {
        courses: [],
        tasks: [],
        changes: [],
        theme: 'system',
        leads: [60, 1440],
        started: true,
      },
    }
    const salt = randomBytes(16)
    const proof = await derivePassword(password, salt)
    const added = this.db
      .prepare(
        `
      INSERT INTO accounts(id, alias, salt, proof, revision, envelope)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(alias) DO NOTHING
    `,
      )
      .run(
        account.id,
        this.alias(username),
        salt,
        proof,
        account.revision,
        this.seal(account, account.revision),
      )
    if (!added.changes) throw new PublicError('That username is unavailable.', 409)
    return account
  }

  async login(name: string, password: string): Promise<Account> {
    const username = usernameFor(name)
    if (!password || password.length > 256) throw invalidLogin()
    const row = this.db
      .prepare('SELECT id, salt, proof FROM accounts WHERE alias=?')
      .get(this.alias(username))
    // Do the same expensive work for a nonexistent account.
    const proof = await derivePassword(password, row ? (row.salt as Uint8Array) : randomBytes(16))
    if (!row || !timingSafeEqual(proof, row.proof as Uint8Array)) throw invalidLogin()
    return this.get(String(row.id))
  }

  /** Rate limits persist across restarts. The API runs behind a local reverse
   * proxy, so untrusted forwarding headers cannot be the source of identity. */
  limit(name: string) {
    const now = Date.now()
    this.db.prepare('DELETE FROM attempts WHERE expires<=?').run(now)
    const use = this.db.prepare(`
      INSERT INTO attempts(bucket, expires, count) VALUES (?, ?, 1)
      ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count
    `)
    if (
      Number(use.get('service', now + 60_000)?.count) > 60 ||
      Number(use.get(this.alias(name.trim().toLowerCase()), now + 5 * 60_000)?.count) > 10
    )
      throw new PublicError('Too many sign-in attempts. Try again in a few minutes.', 429)
  }

  startSession(id: string) {
    const token = randomBytes(32).toString('hex')
    this.db
      .prepare('INSERT INTO sessions(hash, owner, expires) VALUES (?, ?, ?)')
      .run(digest(token), id, Date.now() + sessionSeconds * 1000)
    return token
  }

  owner(hash: string) {
    const row = this.db
      .prepare('SELECT owner FROM sessions WHERE hash=? AND expires>?')
      .get(hash, Date.now())
    return row ? String(row.owner) : undefined
  }

  revoke(hash: string) {
    this.db.prepare('DELETE FROM sessions WHERE hash=?').run(hash)
  }

  expired() {
    return this.db
      .prepare('DELETE FROM sessions WHERE expires<=? RETURNING hash, owner')
      .all(Date.now())
  }

  remove(id: string) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const sessions = this.db.prepare('SELECT hash FROM sessions WHERE owner=?').all(id)
      this.db.prepare('DELETE FROM accounts WHERE id=?').run(id)
      this.db.exec('COMMIT')
      return sessions.map((row) => String(row.hash))
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}
