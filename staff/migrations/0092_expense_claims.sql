CREATE TABLE yg_expense_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  applicant_email TEXT NOT NULL,
  applicant_name TEXT NOT NULL,
  title TEXT NOT NULL,
  allocation TEXT NOT NULL,
  expense_date TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  expense_reference TEXT NOT NULL COLLATE NOCASE,
  evidence_url TEXT NOT NULL,
  supporting_url TEXT,
  submitted_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'reviewed', 'approved', 'paid', 'returned', 'withdrawn')),
  reviewed_by TEXT,
  reviewed_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  closed_by TEXT,
  closed_at TEXT,
  return_reason TEXT,
  payment_date TEXT,
  payment_reference TEXT COLLATE NOCASE,
  payment_url TEXT
);

CREATE UNIQUE INDEX yg_expense_claims_active_reference
  ON yg_expense_claims (applicant_email, expense_reference)
  WHERE status NOT IN ('returned', 'withdrawn');

CREATE UNIQUE INDEX yg_expense_claims_payment_reference
  ON yg_expense_claims (payment_date, payment_reference)
  WHERE status = 'paid';

CREATE INDEX yg_expense_claims_applicant ON yg_expense_claims (applicant_email, id DESC);
