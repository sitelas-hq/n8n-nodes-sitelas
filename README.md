# n8n-nodes-sitelas

Sitelas for [n8n](https://n8n.io): change your [Sitelas](https://sitelas.com)
website in plain words from any workflow, and start a workflow when someone
fills in a form on it.

## Nodes

- **Sitelas** (action, also usable as a tool by n8n's AI Agent)
  - **Ask Assistant** — site, instruction, Publish Automatically (off by
    default), and options: image URLs (up to 5, separated by commas or new
    lines), Wait for Result (on), Max Wait (10 minutes, at most 15). Sends
    `wait: false` with `request_id = n8n-{executionId}-{item}`, so a retried
    step is answered from the first request instead of running twice, then
    reads `GET /assistant/tasks/{id}` every 5 seconds until it finishes. A
    request still working when the wait ends comes out with status `working`;
    it carries on, and the owner is emailed. `refused` or `failed` is an error
    with Sitelas's reason (an item, under Continue On Fail).
  - **Get Request** — one request by its ID.
- **Sitelas Trigger** (polling) — new form submissions on one site, optionally
  one form type. The first poll after activation only remembers what is already
  there (no replay); a manual "Fetch Test Event" returns the newest one. Up to
  500 ids are remembered; more than 100 submissions between two polls would
  drop the oldest.

## Credentials

A Sitelas API key (`stl_pat_…`): sitelas.com → Dashboard → Settings → API
keys. "Read & write" for the assistant; "Read only" is enough for the trigger.
Sent as `Authorization: Bearer …` to `https://sitelas.com/api/v1` only.

## Templates

Ready-made workflows are in [`templates/`](templates/): new Google reviews into
testimonials, and Google Sheets rows into site items.

## Develop

```bash
npm install
npm test        # builds, then runs test/*.test.mjs against a fake n8n context
npm run lint    # n8n's community-node rules
npx n8n-node dev  # n8n in Docker with this node linked (shows as CUSTOM.sitelas)
```

The nodes call `https://sitelas.com/api/v1`; use an API key from a test
account. API reference: https://sitelas.com/docs/agents#rest-api

## Release

Published to npm from GitHub Actions with provenance (`.github/workflows/publish.yml`),
as n8n requires for verified community nodes: `npm run release` bumps the version,
tags it and pushes; the workflow publishes the tag. npm trusts this repository as a
Trusted Publisher, so no token is stored here.

## License

MIT
