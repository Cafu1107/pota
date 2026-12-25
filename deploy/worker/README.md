# pota-proxy

The Cloudflare Worker that serves Pota's data proxy for the GitHub Pages build. It forwards
`/proxy/<upstream>/<path>` to the allowlisted sources in `server/upstreams.mjs`, adds CORS for the
origins in `wrangler.toml`, keeps recent responses in memory (stale-while-revalidate), and lets
Cloudflare's edge cache hold upstream answers so every isolate in a data center shares them.
`/proxy/fls-lite/<id>` returns the condensed live score that score lists poll.
`/img/tbf/<path>` passes TBF crests and player photos through (tbf.org.tr sends
`Cross-Origin-Resource-Policy: same-origin`, so browsers refuse them on other sites); only the
`res/` and `assets/images/sites-logo/` folders and image types are allowed, cached for a week.

`/mac/<league>/<game>` is what a shared game link points to: a small page whose Open Graph tags carry
the real score for WhatsApp, X and the like, and which sends people on to `SITE_URL` (in
`wrangler.toml`). With `.png` it is the picture of that score, `?l=en` makes both English. The score
is read from the source, never from the link. The picture is written straight from precomputed runs
of color (`src/previewImage.ts`), because the free plan allows 10 ms of CPU per request; the letters
come from `scripts/make-preview-font.mjs`.

```bash
npm install
npx wrangler login   # once, opens the browser
npm run dev          # local test on http://127.0.0.1:8787
npm run deploy       # prints the workers.dev address
```

Point the site at it by setting `VITE_PROXY_BASE` (or the repo's `POTA_PROXY_BASE` Actions
variable) to `https://<worker>.<account>.workers.dev/proxy`.
