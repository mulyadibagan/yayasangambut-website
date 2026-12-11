CREATE TABLE yg_expense_claim_emails (
 id TEXT PRIMARY KEY,
 request_id INTEGER NOT NULL REFERENCES yg_expense_claims(id),
 payload TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt_at TEXT NOT NULL,
 lease_until TEXT,
 sent_at TEXT
);
CREATE INDEX yg_expense_claim_emails_pending ON yg_expense_claim_emails(next_attempt_at) WHERE sent_at IS NULL;
