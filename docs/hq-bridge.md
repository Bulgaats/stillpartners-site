# HQ bridge contract

The AI CEO talks to `/office/hq` through a scoped bridge. The bridge can only read and write the HQ work board. It cannot pay, send mail, delete company data, or change accounting tables.

## Pairing

1. The AI CEO creates a secret token and computes `SHA-256` hex of that token.
2. An active finance admin opens `/office/hq?pair=<sha256 hex>`. If the admin is not signed in, login keeps that `pair` value in the `next` path.
3. The admin presses **Холболтыг баталгаажуулах**. The page then shows that AI CEO is connected and removes `pair` from the URL.
4. The server stores only the hash. Pairing again rotates the hash and clears any old webhook. Revoke lives in the Audit room and asks for confirmation.
5. No new Vercel environment variable is required. Webhook secrets are encrypted with a key derived from the existing server-side Supabase service credential.

Admin pairing API, same-origin session cookie:

- `POST /api/office/hq/pair` body `{"action":"pair","hash":"<64 hex>"}`
- `POST /api/office/hq/pair` body `{"action":"revoke"}`

## Authentication

Every bridge request sends:

```
Authorization: Bearer <token>
```

A missing or malformed token is rejected with 401 before any storage read or write. The server hashes a present token and compares it with the stored hash in constant time.

## Reads

`GET /api/office/hq/bridge?view=tasks`

```json
{"tasks":[{"id":"uuid","text":"...","urgency":"normal","department":"finance","status":"queued","result":null,"ownerReply":null,"requestId":"uuid","createdAt":"...","updatedAt":"...","claimedAt":null}]}
```

This list includes every queued, in-progress, and needs-owner task, including older ones. Closed history is windowed separately.

`GET /api/office/hq/bridge?view=decisions`

```json
{"decisions":[{"id":"uuid","title":"...","detail":"...","action":"review","target":"","status":"approved","requestedAt":"...","decidedAt":"...","decidedBy":"..."}]}
```

`GET /api/office/hq/bridge?view=summary`

```json
{"summary":{"generatedAt":"...","today":"YYYY-MM-DD","source":"live","rooms":{},"unavailable":[]}}
```

The summary is a read-only server-side snapshot. It uses the service role and select-only queries. Locations are derived from `jobs` and `clients`, because `office_locations` requires a signed-in user.

`GET /api/office/hq/bridge?view=board`

```json
{"work":[],"audit":[],"comms":[],"handoffs":[],"tasks":[],"decisions":[]}
```

## Writes

`POST /api/office/hq/bridge` with JSON `action`:

| action | body | result |
|---|---|---|
| `claim` | `{"action":"claim","id":"uuid"}` | queued task becomes `in_progress`; repeat claim is idempotent |
| `update_task` | `{"action":"update_task","id":"uuid","status":"queued\|in_progress\|needs_owner\|done\|failed","result":"..."}` | updates status and result text; line breaks are kept. Setting `needs_owner` clears any previous `ownerReply` |
| `publish_work` | `{"action":"publish_work","id":"uuid","department":"finance","title":"...","detail":"...","status":"open\|waiting\|done\|blocked","sourceRef":"...","at":"ISO timestamp"}` | shows in the matching room |
| `publish_decision` | `{"action":"publish_decision","id":"uuid","title":"...","detail":"...","decisionAction":"review","target":""}` | owner sees a decision request |
| `withdraw_decision` | `{"action":"withdraw_decision","id":"uuid"}` | withdraws a pending decision |
| `publish_comm` | `{"action":"publish_comm","id":"uuid","department":"ops","sender":"...","receiver":"...","message":"...","at":"ISO timestamp"}` | communication entry |
| `publish_audit` | `{"action":"publish_audit","id":"uuid","title":"...","detail":"...","severity":"info\|contradiction\|gap","at":"ISO timestamp"}` | independent audit finding |
| `resolve_audit` | `{"action":"resolve_audit","id":"uuid"}` | marks a finding resolved |
| `publish_handoff` | `{"action":"publish_handoff","id":"uuid","from":"ops","to":"finance","item":"...","verified":true,"at":"ISO timestamp"}` | travelling dots follow this handoff |
| `register_webhook` | `{"action":"register_webhook","url":"https://...","secret":"..."}` | stores URL and encrypted secret |
| `clear_webhook` | `{"action":"clear_webhook"}` | removes webhook |

`at` must be a real timestamp. Writes with the same `id` are idempotent.

## Wake-up webhook

When a new owner task, an owner reply, or an owner decision is saved, the server POSTs:

```json
{"type":"task","id":"uuid"}
```

or

```json
{"type":"decision","id":"uuid"}
```

Header:

```
X-Stillpartners-HQ-Signature: t=<unix>,v1=<hex hmac sha256 of "<t>.<body>">
```

The URL must be `https`. Private, loopback, and link-local hosts are refused. The owner office API saves the task or decision first and returns that response before the webhook is sent. A failed webhook does not delete the task. The bridge can always pull pending items.

## Owner office API

The signed-in admin page uses:

- `GET /api/office/hq/office`
- `GET /api/office/hq/office?scope=board`
- `POST /api/office/hq/office` `{"action":"objective","objective":"...","urgency":"normal","department":"all","requestId":"uuid"}`
- `POST /api/office/hq/office` `{"action":"decide_approval","id":"uuid","decision":"approved"}`
- `POST /api/office/hq/office` `{"action":"reply_task","id":"uuid","reply":"..."}`

A repeated `requestId` returns the already saved task. If the owner changes the task text after a failed submit, the page uses a new `requestId`. The office records the decision. It does not pay, send, or delete.

The live board is stored as one JSON file per item, plus a per-collection index under `office-internal/hq/live/indexes/`. A board read uses those indexes. Every open task, open work item, pending decision, and unresolved audit finding stays visible regardless of age. Only closed history is windowed. Each index records the storage timestamp seen for every item file, including closed items dropped from the window. On load, the server lists the collection folder once, re-reads only new or newer item files, and repairs the index if a concurrent write left it stale. Storage downloads bypass CDN cache with a cache nonce and `no-store`. A write is confirmed only after a fresh read; an older cached copy is retried and is not treated as a conflict.

`GET /api/office/hq/office` also returns `liveSummary`, the office records before published work is merged in. While the page is open, a board-only poll re-merges published work and unresolved audit findings into the rooms from that live summary so badges stay current and records are not duplicated.
