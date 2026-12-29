// The one connection to the club server: who is logged in, and every request.

export const inApp = '__TAURI_INTERNALS__' in window

export class ApiError extends Error {
  constructor(public code: number, message: string) {
    super(message)
  }
}

const saved = (k: string) => localStorage.getItem(`club:${k}`) ?? ''
const save = (k: string, v: string) => (v ? localStorage.setItem(`club:${k}`, v) : localStorage.removeItem(`club:${k}`))

export const session = $state({
  /** Empty in a browser, where the server that sent the page is the right one. */
  server: saved('server') || (inApp ? 'http://127.0.0.1:8787' : ''),
  token: saved('token'),
  role: saved('role') as '' | 'kid' | 'mentor',
  offline: false,
  /** Shown on the login screen after being logged out. */
  goodbye: '',
})

export function setServer(url: string) {
  session.server = url
  save('server', url)
}

export function logIn(token: string, role: 'kid' | 'mentor') {
  Object.assign(session, { token, role, goodbye: '' })
  save('token', token)
  save('role', role)
}

export function logOut(message = '') {
  if (session.token && !message) void api('POST', '/logout').catch(() => {})
  Object.assign(session, { token: '', role: '', goodbye: message })
  save('token', '')
  save('role', '')
}

export async function api<T = unknown>(method: string, path: string, body?: unknown, server = session.server): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${server}/api${path}`, {
      method,
      headers: {
        ...(session.token && { Authorization: `Bearer ${session.token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    session.offline = true
    throw new ApiError(0, "Can't reach the club server. What you've typed is safe on this device.")
  }
  session.offline = false
  if (res.status === 204 || res.status === 201) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const message = data?.error ?? 'Something went wrong. Try again.'
    if (res.status === 401 && session.token) logOut(message)
    throw new ApiError(res.status, message)
  }
  if (data === null) throw new ApiError(0, "That address isn't a Learning Club server.")
  return data as T
}

/** Calls `changed` whenever something changes, and after every reconnect. */
export function listen(changed: () => void): () => void {
  const stop = new AbortController()
  const run = async () => {
    while (!stop.signal.aborted) {
      try {
        const res = await fetch(`${session.server}/api/events`, {
          headers: { Authorization: `Bearer ${session.token}` },
          signal: stop.signal,
        })
        if (res.status === 401) return changed() // The refresh logs out properly.
        if (res.ok && res.body) {
          changed()
          const reader = res.body.getReader()
          const text = new TextDecoder()
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            if (text.decode(value, { stream: true }).includes('data:')) changed()
          }
        }
      } catch {
        if (stop.signal.aborted) return
        session.offline = true
      }
      await new Promise((r) => setTimeout(r, 2500))
    }
  }
  void run()
  return () => stop.abort()
}

/** Text that survives a crash, a flat battery or lost Wi-Fi. */
export class Draft {
  #value = $state('')
  #key: string
  constructor(name: string, start = '') {
    this.#key = `club:draft:${name}`
    this.#value = localStorage.getItem(this.#key) ?? start
  }
  get v() {
    return this.#value
  }
  set v(next: string) {
    this.#value = next
    if (next) localStorage.setItem(this.#key, next)
    else localStorage.removeItem(this.#key)
  }
  /** Forget the saved copy, optionally showing something else. */
  clear(next = '') {
    this.#value = next
    localStorage.removeItem(this.#key)
  }
}

const drafts = () => Object.keys(localStorage).filter((k) => k.startsWith('club:draft:'))
export const hasDrafts = () => drafts().length > 0
/** Tablets get shared, so logging out leaves nothing behind. */
export const clearDrafts = () => drafts().forEach((k) => localStorage.removeItem(k))
