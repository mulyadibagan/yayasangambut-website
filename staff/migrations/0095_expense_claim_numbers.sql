ALTER TABLE yg_expense_claims ADD COLUMN claim_number INTEGER;

WITH numbered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS number
  FROM yg_expense_claims
  WHERE status != 'withdrawn'
)
UPDATE yg_expense_claims
SET claim_number = (SELECT number FROM numbered WHERE numbered.id = yg_expense_claims.id)
WHERE status != 'withdrawn';

CREATE UNIQUE INDEX yg_expense_claims_claim_number
  ON yg_expense_claims (claim_number)
  WHERE claim_number IS NOT NULL;
