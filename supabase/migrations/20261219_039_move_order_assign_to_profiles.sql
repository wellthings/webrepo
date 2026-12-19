ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS order_assign BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE profiles AS p
SET order_assign = k.order_assign
FROM kyc_verifications AS k
WHERE k.user_uuid = p.user_id
  AND k.status = 'approved'
  AND k.order_assign IS NOT NULL;

ALTER TABLE kyc_verifications
  DROP COLUMN IF EXISTS order_assign;

NOTIFY pgrst, 'reload schema';
