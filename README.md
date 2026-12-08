# n8n-nodes-sitelas

Sitelas for [n8n](https://n8n.io): change your [Sitelas](https://sitelas.com)
website in plain words from any workflow, and start a workflow when someone
fills in a form on it.

## Installation

In n8n: **Settings → Community Nodes → Install**, enter `n8n-nodes-sitelas`,
and confirm. The **Sitelas** and **Sitelas Trigger** nodes then appear in the
nodes panel. See n8n's guide to
[installing community nodes](https://docs.n8n.io/integrations/community-nodes/installation/).

## Nodes

- **Sitelas** (action, also usable as a tool by n8n's AI Agent)
  - **Ask Assistant** — site and instruction, plus options: Image URLs (up to
    5, separated by commas or new lines), Publish Automatically (off), Wait for
    Result (on), Max Wait (10 minutes, at most 15). Sends `wait: false` with
    `request_id = n8n-{executionId}-{nodeId}-{runIndex}-{item}`, so a retried
    step is answered from the first request instead of running twice, while two
    Sitelas nodes, or one inside a loop, stay separate requests. It then
    reads `GET /assistant/tasks/{id}` every 5 seconds until it finishes. A
    request still working when the wait ends comes out with status `working`;
    it carries on, and the owner is emailed. `refused` or `failed` is an error
    with Sitelas's reason (an item, under Continue On Fail).
  - **Get Request** — one request by its ID.
- **Sitelas Trigger** (polling) — new form submissions on one site; the Form
  Type filter limits it to one kind of form (contact, quote, booking…). The
  first poll after activation only remembers what is already there (no replay); a manual "Fetch Test Event" returns the newest one. Up to
  500 ids are remembered; more than 100 submissions between two polls would
  drop the oldest.

## Credentials

A Sitelas API key (`stl_pat_…`): sitelas.com → Dashboard → Settings → API
keys. "Read & write" for the assistant; "Read only" is enough for the trigger.
Sent as `Authorization: Bearer …` to `https://sitelas.com/api/v1` only.

## Usage

Add a **Sitelas** node, pick **Ask Assistant**, choose your site, and write the
instruction in plain words, for example:

> Change our Saturday opening hours to 9am–2pm on the contact page.

With **Wait for Result** on (the default), the node outputs the finished
request:

```json
{
  "id": "0b7d6c1e-5a2f-4c3e-9d8a-2f6e1c4b7a90",
  "status": "completed",
  "reply": "Saturday now reads 9am–2pm on the contact page. The change is in your draft; publish it from the email link.",
  "progress": null,
  "site_id": "6f1c2b9e-3d4a-4b5c-8e7f-1a2b3c4d5e6f",
  "preview_url": "https://preview-your-site.sitelas.com/contact",
  "live_url": "https://your-site.sitelas.com/contact",
  "published": false,
  "awaiting_approval": true,
  "held_reason": null,
  "approve_url": "https://sitelas.com/assistant",
  "credits_left": 642,
  "updated_at": "2026-12-08T16:04:12.000Z"
}
```

`status` is `working`, `completed`, `needs_input` (the assistant asked a
question; send the answer as a new request), `failed` or `refused`. `reply` is
the assistant's answer in plain words. `progress` says what it is doing while
`working`. `held_reason` says why a change waits when Publish Automatically was
on but the change was risky. With Wait for Result off, or when Max Wait runs out, the node
outputs the request with status `working`; read it later with **Get Request**
and its `id`.

## Templates

Ready-made workflows are in [`templates/`](templates/): new Google reviews into
testimonials, and Google Sheets rows into site items.

## Develop (contributors)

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
