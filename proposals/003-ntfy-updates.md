# Proposal: Route project updates to ntfy

Send PR milestones, meaningful progress, and genuine user-action requests to one configurable ntfy destination. Idle checks stay quiet. Try authorized alternatives before flagging a blocker.

Keep NTFY_URL and optional NTFY_TOKEN in secrets. Send short summaries and public PR links only. Never send raw logs, secrets, or private content. Use trusted automation context and avoid executing pull request code with access to secrets.

## Publisher sketch (Node 20+)

```js
export async function publishUpdate(message, env = process.env) {
  if (!env.NTFY_URL) throw new Error('NTFY_URL is missing');
  const url = new URL(env.NTFY_URL);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Configure an HTTPS ntfy topic URL without credentials');
  }
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      ...(env.NTFY_TOKEN ? { Authorization: `Bearer ${env.NTFY_TOKEN}` } : {}),
    },
    body: message,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`ntfy returned HTTP ${response.status}`);
}
```

Claude: challenge event coverage, duplicate delivery, and how scheduled Codex updates reach the same publisher without embedding credentials. Verify with mock requests and a test topic before enabling live delivery. GitHub workflows alone cannot see updates that occur only inside Codex.
