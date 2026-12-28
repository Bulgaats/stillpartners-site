# HQ bridge contract

The Still Partners assistant talks to `/office/hq` through a scoped bridge. The bridge can only read and write the HQ work board. It cannot pay, send mail, delete company data, or change accounting tables.

## Pairing

1. The assistant creates a secret token and computes `SHA-256` hex of that token.
2. An active finance admin opens `/office/hq?pair=<sha256 hex>` and presses **Холболтыг баталгаажуулах**.
3. The server stores only the hash. Pairing again rotates the hash. **Холболтыг цуцлах** revokes it.
4. No new Vercel environment variable is required.

Admin pairing API, same-origin session cookie:

- `POST /api/office/hq/pair` body `{"action":"pair","hash":"<64 hex>"}`
- `POST /api/office/hq/pair` body `{"action":"revoke"}`

## Authentication

Every bridge request sends:

```
Authorization: Bearer <token>
```

The server hashes the token and compares it with the stored hash in constant time.

## Reads

`GET /api/office/hq/bridge?view=tasks`

```json
{"tasks":[{"id":"uuid","text":"...","urgency":"normal","department":"finance","status":"queued","result":null,"createdAt":"...","updatedAt":"...","claimedAt":null}]}
```

`GET /api/office/hq/bridge?view=decisions`

```json
{"decisions":[{"id":"uuid","title":"...","detail":"...","action":"review","target":"","status":"approved","requestedAt":"...","decidedAt":"...","decidedBy":"..."}]}
```

`GET /api/office/hq/bridge?view=summary`

```json
{"summary":{"generatedAt":"...","today":"YYYY-MM-DD","source":"live","rooms":{},"unavailable":[]}}
```

The summary is a read-only snapshot of the live Office records.

## Writes

`POST /api/office/hq/bridge` with JSON `action`:

| action | body | result |
|---|---|---|
| `claim` | `{"action":"claim","id":"uuid"}` | queued task becomes `in_progress`; repeat claim is idempotent |
| `update_task` | `{"action":"update_task","id":"uuid","status":"queued\|in_progress\|needs_owner\|done\|failed","result":"..."}` | updates status and result text |
| `publish_work` | `{"action":"publish_work","id":"uuid","department":"finance","title":"...","detail":"...","status":"open\|waiting\|done\|blocked","sourceRef":"...","at":"..."}` | shows in the matching room |
| `publish_decision` | `{"action":"publish_decision","id":"uuid","title":"...","detail":"...","decisionAction":"review","target":""}` | owner sees a decision request |
| `publish_comm` | `{"action":"publish_comm","id":"uuid","department":"ops","sender":"...","receiver":"...","message":"...","at":"..."}` | communication entry |
| `publish_audit` | `{"action":"publish_audit","id":"uuid","title":"...","detail":"...","severity":"info\|contradiction\|gap","at":"..."}` | independent audit finding |
| `publish_handoff` | `{"action":"publish_handoff","id":"uuid","from":"ops","to":"finance","item":"...","verified":true}` | travelling dots follow this handoff |
| `register_webhook` | `{"action":"register_webhook","url":"https://...","secret":"..."}` | stores URL and encrypted secret |
| `clear_webhook` | `{"action":"clear_webhook"}` | removes webhook |

Writes with the same `id` are idempotent.

## Wake-up webhook

When a new owner task or an owner decision is saved, the server POSTs:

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

The URL must be `https`. Private, loopback, and link-local hosts are refused. A failed webhook does not delete the task. The bridge can always pull pending items.

## Owner office API

The signed-in admin page uses:

- `GET /api/office/hq/office`
- `POST /api/office/hq/office` `{"action":"objective","objective":"...","urgency":"normal","department":"all"}`
- `POST /api/office/hq/office` `{"action":"decide_approval","id":"uuid","decision":"approved"}`

The office records the decision. It does not pay, send, or delete.
