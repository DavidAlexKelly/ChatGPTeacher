<script lang="ts">
  import { Draft } from '../lib/api.svelte'
  import { kid } from '../lib/kid.svelte'

  let { first, onstart }: { first: boolean; onstart: () => void } = $props()
  const idea = new Draft('brief:idea')
  const mustDo = new Draft('brief:must')
  const amazing = new Draft('brief:amazing')
  const enjoys = new Draft('brief:enjoys')
  const age = new Draft('brief:age')
  const experience = new Draft('brief:experience')

  const IDEAS = [
    ['🎮', 'A game where '], ['🌍', 'A website about '], ['🧪', 'A simulation of '],
    ['🗺️', 'A map that shows '], ['📡', 'A way to see how messages cross the internet'], ['🎨', 'A machine that draws '],
  ]
  const DONE = [['none', 'Never'], ['little', 'A little'], ['lots', 'A lot']]
  let box: HTMLTextAreaElement

  async function start(e: SubmitEvent) {
    e.preventDefault()
    const sent = await kid.send('/course', {
      idea: idea.v, must_do: mustDo.v, amazing: amazing.v, enjoys: enjoys.v, age: Number(age.v), experience: experience.v,
    })
    if (!sent) return
    for (const d of [idea, mustDo, amazing, enjoys, age, experience]) d.clear()
    onstart()
  }
</script>

<main>
  <form class="stack" onsubmit={start}>
    <div>
      <h1>{first ? 'What do you want to make?' : 'What do you want to make next?'}</h1>
      <p class="soft">Anything you can make with a computer. You learn the ideas behind it, and each time you get one, the next piece gets built for you.</p>
    </div>
    <div class="ideas" role="group" aria-label="Ways to start">
      {#each IDEAS as [icon, text] (text)}<button type="button" class="small" onclick={() => { idea.v = text; box.focus() }}><span aria-hidden="true">{icon}</span> {text.trim()}{text.endsWith(' ') ? '…' : ''}</button>{/each}
    </div>
    <label>My idea <textarea class="big" bind:this={box} bind:value={idea.v} maxlength="1500" required placeholder="A game where you pick a knight or a wizard and…"></textarea></label>
    <div class="two">
      <label>What must it do? <textarea bind:value={mustDo.v} maxlength="1500" placeholder="The things it can't be without"></textarea></label>
      <label>What would make it amazing? <textarea bind:value={amazing.v} maxlength="1500" placeholder="Dream big"></textarea></label>
    </div>
    <label>What else do you enjoy? <input bind:value={enjoys.v} maxlength="1500" placeholder="Football, drawing, space…" /></label>
    <div class="two">
      <label>How old are you? <input type="number" inputmode="numeric" min="6" max="19" required bind:value={age.v} /></label>
      <fieldset>
        <legend>Have you done any coding?</legend>
        <div class="row">
          {#each DONE as [v, name] (v)}<label class={['pick', { on: experience.v === v }]}><input class="vh" type="radio" name="experience" value={v} required bind:group={experience.v} />{name}</label>{/each}
        </div>
      </fieldset>
    </div>
    <div class="row between">
      <button class="go" disabled={!!kid.busy}>{kid.busy ? 'One moment…' : "Let's make it"}</button>
      <p class="small soft">Your teacher is an AI, not a person, and it can be wrong. Don't write your full name, address or school.</p>
    </div>
  </form>
</main>

<style>
  main { max-width: 48rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
  h1 { font-size: 2rem; margin-bottom: 0.4rem; }
  .ideas { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .ideas button { border-color: var(--line); text-align: left; }
  .big { min-height: 7rem; font-size: 1.15rem; }
  textarea { min-height: 5rem; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); gap: 1rem; }
  fieldset { border: 0; padding: 0; margin: 0; }
  legend { font-weight: 650; padding: 0; margin-bottom: 0.3rem; }
  .pick { display: inline-grid; place-content: center; min-height: 46px; padding: 0 1.1rem; border: 2px solid var(--line); border-radius: 999px; background: var(--card); cursor: pointer; }
  .pick.on { background: var(--ink); border-color: var(--ink); color: #fff; }
  .pick:focus-within { outline: 3px solid var(--leaf); outline-offset: 2px; }
  .between p { flex: 1 1 16rem; }
</style>
