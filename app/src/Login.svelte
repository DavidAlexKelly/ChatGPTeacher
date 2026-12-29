<script lang="ts">
  import { api, inApp, logIn, session, setServer } from './lib/api.svelte'

  type Status = { app: string; demo: boolean; needs_setup: boolean }
  let who = $state<'kid' | 'mentor'>('kid')
  let name = $state('')
  let secret = $state('')
  let setupCode = $state('')
  let error = $state('')
  let busy = $state(false)
  let status = $state<Status | null>(null)
  let address = $state(session.server)
  let changing = $state(false)

  const getStatus = async (server: string) => {
    const s = await api<Status>('GET', '/status', undefined, server)
    if (s.app !== 'learning-club') throw new Error("That address isn't a Learning Club server.")
    return s
  }
  const check = () =>
    getStatus(session.server).then((s) => (status = s)).catch(() => { changing = inApp })
  void check()

  let setup = $derived(!!status?.needs_setup)

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    if (busy) return
    busy = true
    error = ''
    try {
      const [path, body] = setup
        ? ['/setup', { setup_code: setupCode, name, password: secret }]
        : who === 'kid'
          ? ['/login/kid', { nickname: name, code: secret }]
          : ['/login/mentor', { name, password: secret }]
      const r = await api<{ token: string; role: 'kid' | 'mentor' }>('POST', path as string, body)
      logIn(r.token, r.role)
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = false
    }
  }

  const insecure = $derived(/^http:\/\/(?!(127\.0\.0\.1|localhost)([:/]|$))/.test(address.trim()))

  async function saveAddress(e: SubmitEvent) {
    e.preventDefault()
    error = ''
    let url = address.trim().replace(/\/+$/, '')
    if (!/^https?:\/\//.test(url)) url = `https://${url}`
    try {
      status = await getStatus(url)
      address = url
      setServer(url)
      changing = false
    } catch (e) {
      error = (e as Error).message
    }
  }
</script>

<main>
  <header>
    <img src="/icon.svg" alt="" width="76" height="76" />
    <h1>Learning Club</h1>
    <p>Dream it up. Learn how it works. Watch it get built.</p>
  </header>

  <div class="card stack">
    {#if session.goodbye}<p class="notice">{session.goodbye}</p>{/if}
    {#if changing}
      <form class="stack" onsubmit={saveAddress}>
        <h2>Where is your club?</h2>
        <label>Club address <input autocorrect="off" bind:value={address} inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://club.example.org" /></label>
        {#if insecure}<p class="notice small">This address starts with http, so others on the same Wi-Fi could read what's sent. Only use it for testing.</p>{/if}
        {#if error}<p class="alarm" role="alert">{error}</p>{/if}
        <button class="go">Connect</button>
      </form>
    {:else}
      {#if setup}
        <h2>Set up the first mentor</h2>
        <p class="soft">The setup code was printed where the server was started.</p>
      {:else}
        <div class="who" role="group" aria-label="Who are you?">
          <button aria-pressed={who === 'kid'} onclick={() => { who = 'kid'; secret = ''; error = '' }}>I'm a learner</button>
          <button aria-pressed={who === 'mentor'} onclick={() => { who = 'mentor'; secret = ''; error = '' }}>I'm a mentor</button>
        </div>
      {/if}
      <form class="stack" onsubmit={submit}>
        {#if setup}<label>Setup code <input autocorrect="off" bind:value={setupCode} autocapitalize="characters" autocomplete="off" required /></label>{/if}
        <label>{!setup && who === 'kid' ? 'Nickname' : 'Name'} <input autocorrect="off" bind:value={name} autocomplete="username" autocapitalize="words" spellcheck="false" required /></label>
        {#if !setup && who === 'kid'}
          <label>Code from your mentor <input autocorrect="off" class="code" bind:value={secret} autocapitalize="characters" autocomplete="off" spellcheck="false" required /></label>
        {:else}
          <label>Password <input autocorrect="off" type="password" bind:value={secret} autocomplete={setup ? 'new-password' : 'current-password'} required /></label>
        {/if}
        {#if error}<p class="alarm" role="alert">{error}</p>{/if}
        <button class="go" disabled={busy}>{busy ? 'One moment…' : setup ? 'Create mentor' : "Let's go"}</button>
      </form>
      {#if status?.demo}<p class="notice small">Demo mode: the AI's replies are scripted.</p>{/if}
      {#if inApp}<button class="link" onclick={() => { changing = true; error = '' }}>Change club address</button>{/if}
    {/if}
  </div>
</main>

<style>
  main { max-width: 26rem; margin: 0 auto; padding: max(2rem, 8vh) 1rem 2rem; display: grid; gap: 1.5rem; }
  header { display: grid; justify-items: start; gap: 0.4rem; }
  h1 { font-size: 2.2rem; }
  .who { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
  .who button { padding-inline: 0.5rem; border-color: var(--line); }
  .who button[aria-pressed='true'] { background: var(--ink); border-color: var(--ink); color: #fff; }
  .code { text-transform: uppercase; letter-spacing: 0.12em; }
</style>
