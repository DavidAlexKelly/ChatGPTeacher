import { api, ApiError } from './api.svelte'
import type { KidState } from './types'

/** The kid's whole state, always exactly as the server last sent it. */
class KidStore {
  s = $state<KidState | null>(null)
  error = $state('')
  /** The request in progress, so buttons can show it. */
  busy = $state('')
  #sent = 0
  #shown = 0

  async #load(request: () => Promise<KidState>) {
    const n = ++this.#sent
    const next = await request()
    // A slow old answer must not replace a newer one.
    if (n > this.#shown) {
      this.#shown = n
      this.s = next
    }
  }

  async refresh() {
    try {
      await this.#load(() => api('GET', '/kid/state'))
    } catch (e) {
      if (!this.s) this.error = (e as Error).message
    }
  }

  /** Sends something. Returns true if the server accepted it. */
  async send(path: string, body: unknown = {}): Promise<boolean> {
    if (this.busy) return false
    this.busy = path
    this.error = ''
    try {
      await this.#load(() => api('POST', `/kid${path}`, body))
      return true
    } catch (e) {
      this.error = (e as Error).message
      if (e instanceof ApiError && e.code === 423) await this.refresh()
      return false
    } finally {
      this.busy = ''
    }
  }

  act(type: string, fields: object = {}) {
    return this.send('/action', { type, ...fields })
  }

  reset() {
    this.s = null
    this.error = ''
    this.busy = ''
  }
}
export const kid = new KidStore()
