CREATE TABLE IF NOT EXISTS finance_sso (
  id TEXT PRIMARY KEY, parent TEXT NOT NULL, challenge TEXT NOT NULL,
  destination TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS finance_sso_expiry ON finance_sso(expires);
