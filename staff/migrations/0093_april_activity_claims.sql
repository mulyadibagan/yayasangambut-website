CREATE TABLE yg_april_activity_claims (
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (period_start, period_end, version)
);

INSERT INTO yg_april_activity_claims VALUES (
  '2026-10-01', '2026-12-31', 1,
  '{"period":"Oktober–November 2026","status":"reviewed","document":"https://drive.google.com/file/d/1QkZXBLVxG58QsdNDB5A7MRPW0rMMQrUc/view","items":[{"code":"1.1","amount":9918000},{"code":"2.1","amount":11300000},{"code":"2.2","amount":3356000},{"code":"3.4","amount":2760000}]}',
  'import', '2026-12-10T00:00:00Z'
);
