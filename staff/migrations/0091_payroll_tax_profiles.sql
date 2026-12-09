CREATE TABLE yg_payroll_tax_profiles (
  staff_key TEXT NOT NULL,
  tax_year INTEGER NOT NULL,
  name TEXT NOT NULL,
  married INTEGER NOT NULL CHECK(married IN (0,1)),
  dependents INTEGER CHECK(dependents BETWEEN 0 AND 3),
  ptkp TEXT CHECK(ptkp IN ('TK/0','TK/1','TK/2','TK/3','K/0','K/1','K/2','K/3')),
  actor TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (staff_key, tax_year)
);
