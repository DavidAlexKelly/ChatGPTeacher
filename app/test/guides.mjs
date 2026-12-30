// Reads skills/kits.md the way the server does: one part for each kit.
import { readFileSync } from 'node:fs'
export const guides = readFileSync(new URL('../../skills/kits.md', import.meta.url), 'utf8').split(/^## /m).slice(2).map((part) => {
  const [name, ...rest] = part.split('\n'), text = rest.join('\n')
  return { name, line: text.match(/^> (.+)$/m)?.[1] ?? '', text, code: text.match(/```js\n([\s\S]*?)```/)?.[1] ?? '' }
})
