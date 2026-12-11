export function createClientMessageId(uid = "user") {
  return `${uid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function dedupeMessages(messages = []) {
  const seen = new Set();
  const out = [];
  for (const msg of messages) {
    const id = msg?.id || msg?.messageId || msg?.clientMsgId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(msg);
  }
  return out;
}

export function mergeHistoryBatch(existing = [], olderBatch = []) {
  const existingIds = new Set(existing.map((m) => m.id || m.messageId));
  const fresh = olderBatch.filter((m) => !existingIds.has(m.id || m.messageId));
  return [...fresh, ...existing];
}
