// What a game remembers: which state it's in, undo, saves and best scores.
import { clone, num } from 'kits/core'
/** States with `enter`, `update`, `leave`, and `next`: a check for each state it can move to. */
export function machine(states, start = Object.keys(states)[0], owner = {}) {
  const me = {
    now: '', before: '', time: 0, owner,
    is: (...names) => names.includes(me.now),
    go(name, data) {
      if (!states[name]) throw new Error(`There's no state "${name}". There are: ${Object.keys(states).join(', ')}`)
      states[me.now]?.leave?.(owner, me)
      me.before = me.now; me.now = name; me.time = 0
      states[name].enter?.(owner, data, me)
    },
    update(dt) {
      me.time += num(dt)
      states[me.now].update?.(owner, dt, me)
      for (const [to, when] of Object.entries(states[me.now].next ?? {})) if (typeof when === 'number' ? me.time >= when : when(owner, me)) { me.go(to); break }
    },
  }
  me.go(start)
  return me
}
/** Undo and redo for any plain data. */
export function history(value, most = 100) {
  let past = [], future = []
  const me = {
    value: clone(value),
    set(next) { past.push(me.value); if (past.length > most) past.shift(); me.value = clone(next); future = []; return me.value },
    change: (f) => { const next = clone(me.value); return me.set(f(next) ?? next) },
    undo() { if (past.length) { future.push(me.value); me.value = past.pop() } return me.value },
    redo() { if (future.length) { past.push(me.value); me.value = future.pop() } return me.value },
    get canUndo() { return past.length > 0 }, get canRedo() { return future.length > 0 },
  }
  return me
}
/** Kept while the page is open. Closing the page forgets it. */
export function store(name = 'game') {
  const read = () => { try { return JSON.parse(localStorage.getItem(name) ?? '{}') ?? {} } catch { return {} } }
  const me = {
    get: (key, or = null) => read()[key] ?? or,
    set(key, value) { try { localStorage.setItem(name, JSON.stringify({ ...read(), [key]: value })) } catch { /* Playing on matters more. */ } },
    /** True when it beats the best so far. `lower` is for times. */
    best(key, score, lower = false) { const was = me.get(key); const better = was === null || (lower ? score < was : score > was); if (better) me.set(key, score); return better },
    /** Adds to a table of the top few, and gives it back. */
    table(key, entry, most = 10, lower = false) { const all = [...me.get(key, []), entry].sort((a, b) => (lower ? 1 : -1) * (num(a.score) - num(b.score))).slice(0, most); me.set(key, all); return all },
    clear() { try { localStorage.removeItem(name) } catch { /* As above. */ } },
  }
  return me
}
