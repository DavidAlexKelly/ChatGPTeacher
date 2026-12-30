<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'

  let { onstart }: { onstart: () => void } = $props()
  const idea = new Draft('maker:idea')
  const age = new Draft('brief:age')
  const experience = new Draft('brief:experience')
  const READY = [['kart', '🏎️', 'Kart game', 'A kart, a track, a cone and a finish line'], ['jumper', '🦊', 'Jumping game', 'A fox, platforms, coins and a slime'], ['clicker', '🍪', 'Cookie clicker', 'A giant cookie and an oven']]
  const DONE = [['none', 'Never'], ['little', 'A little'], ['lots', 'A lot']]
  let form: HTMLFormElement

  async function start(kit = '') {
    if (kit) {
      // The idea isn't needed for these, but the rest is.
      const missing = [...form.querySelectorAll<HTMLInputElement>('input')].find((i) => !i.checkValidity())
      if (missing) { missing.reportValidity(); return }
    }
    const sent = await kid.send(kit ? '/maker/ready' : '/maker/start', { idea: idea.v, age: Number(age.v), experience: experience.v, kit })
    if (!sent) return
    if (!kit) idea.clear()
    for (const d of [age, experience]) d.clear()
    onstart()
  }
</script>

<main>
  <form class="stack" bind:this={form} onsubmit={(e) => { e.preventDefault(); void start() }}>
    <div>
      <h1>What game do you want to make?</h1>
      <p class="soft">You get the things in it, such as a kart and a track. Then you decide what happens: pick blocks like “when” and “if”, and write inside them in your own words.</p>
    </div>
    <div class="two">
      <label>How old are you? <input type="number" inputmode="numeric" min="6" max="19" required bind:value={age.v} /></label>
      <fieldset>
        <legend>Have you done any coding?</legend>
        <div class="row">
          {#each DONE as [v, name] (v)}<label class={['pick', { on: experience.v === v }]}><input class="vh" type="radio" name="experience" value={v} required bind:group={experience.v} />{name}</label>{/each}
        </div>
      </fieldset>
    </div>
    <label>My idea <textarea class="big" bind:value={idea.v} maxlength="1000" required placeholder="A game where a shark has to…"></textarea></label>
    <div class="row between">
      <button class="go" disabled={!!kid.busy}>{kid.busy ? 'One moment…' : 'Make my things'}</button>
      <p class="small soft">The parts are made by an AI, not a person, and it can be wrong. Don't write your full name, address or school.</p>
    </div>
    <h2>Or start right away with one of these</h2>
    <div class="ready">
      {#each READY as [id, icon, name, what] (id)}
        <button type="button" disabled={!!kid.busy} onclick={() => void start(id)}><span class="icon" aria-hidden="true">{icon}</span><strong>{name}</strong><span class="small soft">{what}</span></button>
      {/each}
    </div>
  </form>
</main>

<style>
  main { max-width: 48rem; margin: 0 auto; padding: 1rem 1.25rem 4rem; }
  h1 { font-size: 2rem; margin-bottom: 0.4rem; }
  h2 { margin-top: 1rem; }
  .big { min-height: 7rem; font-size: 1.15rem; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); gap: 1rem; }
  fieldset { border: 0; padding: 0; margin: 0; }
  legend { font-weight: 650; padding: 0; margin-bottom: 0.3rem; }
  .pick { display: inline-grid; place-content: center; min-height: 46px; padding: 0 1.1rem; border: 2px solid var(--line); border-radius: 999px; background: var(--card); cursor: pointer; }
  .pick.on { background: var(--ink); border-color: var(--ink); color: #fff; }
  .pick:focus-within { outline: 3px solid var(--leaf); outline-offset: 2px; }
  .between p { flex: 1 1 16rem; }
  .ready { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: 0.75rem; }
  .ready button { display: grid; align-content: start; gap: 0.2rem; justify-items: start; text-align: left; border-radius: 20px; padding: 1rem; border-color: var(--line); font-weight: 400; }
  .icon { font-size: 2rem; line-height: 1.2; }
</style>
