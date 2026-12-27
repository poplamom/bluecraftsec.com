# bluecraftsec.com

Source of https://bluecraftsec.com: 20 field guides for cyber resilience and a homepage. Plain HTML in `public/`, no build step.

## Commands

```sh
npm ci
npm test                                 # links, placeholders, titles, no scripts, content rules
python3 -I scripts/check-refs.py public  # ATT&CK and ATLAS IDs against MITRE's current data
npm run dev                              # local preview on http://localhost:8787
```

A new page needs a canonical link, Open Graph tags and a line in `public/sitemap.xml`; `npm test` says what is missing. Renew `Expires` in `public/.well-known/security.txt` before 1 December 2027.

## Checks

`.github/workflows/ci.yml` runs on every pull request, on `main`, and on Mondays:

| Check | What it covers |
|---|---|
| `test` | site tests, `wrangler deploy --dry-run`, smoke test with security headers |
| `refs` | fails if an ATT&CK or ATLAS ID is unknown or retired |
| `sca` | known vulnerabilities in npm packages |
| `secrets` | gitleaks over the full history |
| `zizmor` | security of the workflows themselves |

`refs` does not judge whether an ID suits the scenario beside it. A reviewer reads that.

## Releasing

A change goes live once a reviewer other than its author has checked it and every check passes. Each release gets a row in the owner's release log. The Cloudflare Worker `bluecraftsec` deploys every merge to `main`, so a merge is a release. After it, run `scripts/smoke.sh https://bluecraftsec.com` and open the changed page. The `uptime` workflow repeats the smoke test every 3 hours.
