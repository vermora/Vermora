<p align="center">
  <img src="brand/mark.svg" width="88" alt="Vermora">
</p>

<h1 align="center">Vermora</h1>

<p align="center"><b>One sentence. A live website.</b><br>
An AI agent that turns a single sentence into a website with a public link.</p>

<p align="center">
  <a href="https://vermora.xyz">vermora.xyz</a> ·
  <a href="https://x.com/Vermora_ai">@Vermora_ai</a>
</p>

![Vermora](worker/site/og.jpg)

---

## What it does

- **Prompt to live link.** Describe a site in one sentence. The agent writes the files and publishes them at `/s/<id>/`.
- **Wallet sign-in.** No email or password. Sign a message with any EVM wallet.
- **Free every day.** A daily free quota runs on Cloudflare Workers AI.
- **Holder access.** Wallets holding the token get a larger daily quota, checked on-chain.
- **OpenAI-compatible API.** `/v1/chat/completions` and `/v1/models` work with any OpenAI client, using a Vermora key.
- **Windows app.** A desktop agent that can work on local folders and publish to your Vermora account.

The whole web product is **one Cloudflare Worker**: website, API, database and hosting of the generated sites.

## Repository layout

```
worker/
  src/worker.js          the Worker: routes, auth, quota, holder check, agent proxy, hosting
  site/                  website pages, CSS and JS (bundled into the Worker at build time)
  build.mjs              bundles site/ + src/ into dist/worker.js with esbuild
  wrangler.example.toml  config template (copy to wrangler.toml)
desktop/
  main.js, preload.js    Electron main process (files, settings, publishing)
  renderer/              desktop app UI
brand/                   logo files
```

## Run the web app

Requirements: [Node.js](https://nodejs.org) 20 or newer and a free Cloudflare account.

```bash
cd worker
npm install
cp wrangler.example.toml wrangler.toml
npx wrangler d1 create vermora      # paste the database_id into wrangler.toml
npm run dev                         # local server at http://localhost:8787
```

Deploy to your Cloudflare account:

```bash
npm run deploy
```

No Wrangler? Run `npm run build` and paste `dist/worker.js` into the Cloudflare dashboard (Workers → Edit code), then add a D1 binding named `DB` and a Workers AI binding named `AI` under Settings → Bindings.

## Configuration

Every setting is an environment variable. Nothing secret lives in the code.

| Variable | Default | Purpose |
|---|---|---|
| `FREE_DAILY` | `25` | Free requests per wallet per day |
| `HOLDER_MIN` | `1000000` | Tokens needed to count as a holder |
| `HOLDER_DAILY` | `100` | Daily requests for holders |
| `TOKEN_CA` | empty | Token contract. Empty hides all token UI and holder checks |
| `TOKEN_SYMBOL` | `VERM` | Token symbol shown on the site |
| `FREE_MODEL` | `@cf/openai/gpt-oss-120b` | Workers AI model behind `vermora/free` |
| `CHAIN_ID` | `99901` | Chain used for sign-in and balance checks (Elysium) |
| `RPC_URL` | `https://rpc.elysium.kinetiq.xyz` | RPC for balance checks |
| `EXPLORER_URL` | Elysium explorer | Explorer links |
| `BUY_URL_BASE` | `https://montramarkets.xyz/token/` | Buy link; the contract address is appended |
| `TOKEN_CA_OLD`, `RPC_URL_OLD` | empty / Robinhood Chain RPC | Optional second token whose balance also counts toward holder access |
| `X_URL`, `TELEGRAM_URL`, `GITHUB_URL` | | Social links; empty links are hidden |
| `DOWNLOAD_WIN_URL` | empty | Windows app download link |
| `OPENROUTER_API_KEY` | secret | Optional. With `TREASURY_ADDRESS`, turns on paid OpenRouter models |
| `TREASURY_ADDRESS` | secret | Optional. Address that receives ETH credit top-ups |
| `MARKUP`, `MIN_CREDIT`, `MIN_TOPUP_ETH`, `WELCOME_CREDIT` | | Optional credit-mode tuning |

## API

Create a key in the dashboard, then:

```bash
curl https://vermora.xyz/v1/chat/completions \
  -H "Authorization: Bearer vm_..." \
  -H "Content-Type: application/json" \
  -d '{"model":"vermora/free","messages":[{"role":"user","content":"Hello"}]}'
```

Other routes: `/api/auth/nonce`, `/api/auth/verify`, `/api/me`, `/api/projects`, `/api/chats`, `/api/keys`, `/api/models`, `/api/health`.

## Desktop app (Windows)

```bash
cd desktop
npm install
npm start           # run in development
npm run package     # build out/Vermora-win32-x64/Vermora.exe
```

In Settings, choose **Vermora** and enter `https://vermora.xyz` with a key from the dashboard, or choose **OpenRouter** and use your own OpenRouter key.

## Token

`$VERM` is the Vermora token on Elysium, launched on Montra. The token gives holder access: a larger daily quota for wallets above `HOLDER_MIN`. The contract address is shown on [vermora.xyz](https://vermora.xyz) and [@Vermora_ai](https://x.com/Vermora_ai). Always check the address there before buying.

## License

[MIT](LICENSE)
