// Durable ledger backed by node:sqlite. One database per session; the adapter
// chooses the path, so recall ids are scoped to that database.

import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";

const SCHEMA = [
  "create table if not exists ledger (",
  "  recall_id text primary key,",
  "  unit_seq integer not null,",
  "  bytes integer not null,",
  "  text text not null,",
  "  scope text not null default '',",
  "  sha256 text not null,",
  "  created_at integer not null",
  ")",
].join("\n");

export function createSqliteLedger(options = {}) {
  const path = options.path ?? ":memory:";
  const prefix = options.recallIdPrefix ?? "recall:";
  const maxEntries = options.maxEntries ?? 0;
  const now = options.now ?? (() => Date.now());
  const db = new DatabaseSync(path);
  db.exec("pragma journal_mode = wal");
  db.exec(SCHEMA);
  // Migration for ledgers created before the scope column existed.
  try { db.exec("alter table ledger add column scope text not null default ''"); } catch { /* already present */ }
  const insert = db.prepare("insert or ignore into ledger (recall_id, unit_seq, bytes, text, scope, sha256, created_at) values (?, ?, ?, ?, ?, ?, ?)");
  const select = db.prepare("select recall_id, unit_seq, bytes, text, scope, sha256 from ledger where recall_id = ?");
  return {
    put({ unitSeq, bytes, text, scope = "" }) {
      const sha256 = createHash("sha256").update(String(scope) + "\u0000" + String(unitSeq) + "\u0000" + text).digest("hex");
      const recallId = prefix + sha256.slice(0, 24);
      insert.run(recallId, unitSeq, bytes, text, scope, sha256, now());
      if (maxEntries > 0) {
        const count = db.prepare("select count(*) as n from ledger").get().n;
        if (count > maxEntries) {
          db.prepare(
            "delete from ledger where recall_id in (select recall_id from ledger order by created_at asc, recall_id asc limit ?)",
          ).run(count - maxEntries);
        }
      }
      return recallId;
    },
    get(recallId) {
      const row = select.get(recallId);
      return row ? { recallId: row.recall_id, unitSeq: row.unit_seq, bytes: row.bytes, text: row.text, scope: row.scope, sha256: row.sha256 } : null;
    },
    count() { return db.prepare("select count(*) as n from ledger").get().n; },
    close() { db.close(); },
  };
}
