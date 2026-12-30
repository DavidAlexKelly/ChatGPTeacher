// Lets Node find kits/* and the bundled libraries, as the app's import map does.
import { registerHooks } from 'node:module'
registerHooks({ resolve: (s, c, next) => (s.startsWith('kits/') ? { url: new URL(`../kits/${s.slice(5)}.js`, import.meta.url).href, shortCircuit: true } : next(s, c)) })
