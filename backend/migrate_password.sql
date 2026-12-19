-- New login: mobile number + password (WhatsApp used only to verify the number at sign up and for forgot password).
-- Run ONCE in phpMyAdmin -> SQL.  WARNING: this deletes ALL old players and everything they had
-- (wallets, tickets, recharges, withdrawals, referrals). Admin / analyst logins and draw results are kept.
USE a177262b_digit;

ALTER TABLE users ADD COLUMN pass_hash VARCHAR(255) NULL AFTER name;

ALTER TABLE wa_logins
  ADD COLUMN purpose ENUM('login','verify','reset') NOT NULL DEFAULT 'login' AFTER nonce_hash,
  ADD COLUMN want_phone VARCHAR(15) NULL AFTER purpose,
  ADD COLUMN new_name VARCHAR(40) NULL AFTER want_phone,
  ADD COLUMN new_pass VARCHAR(255) NULL AFTER new_name;

-- ---------- remove every old player ----------
CREATE TEMPORARY TABLE old_p AS SELECT id FROM users WHERE role = 'player';
DELETE FROM big_wins    WHERE user_id IN (SELECT id FROM old_p);
DELETE FROM tickets     WHERE user_id IN (SELECT id FROM old_p);
DELETE FROM referrals   WHERE referrer_id IN (SELECT id FROM old_p) OR referee_id IN (SELECT id FROM old_p);
DELETE FROM txns        WHERE user_id IN (SELECT id FROM old_p);
DELETE FROM withdrawals WHERE user_id IN (SELECT id FROM old_p);
DELETE FROM recharges   WHERE user_id IN (SELECT id FROM old_p);
DELETE FROM sessions    WHERE user_id IN (SELECT id FROM old_p);
DELETE FROM users       WHERE id IN (SELECT id FROM old_p);
DROP TEMPORARY TABLE old_p;
DELETE FROM otps;
DELETE FROM wa_logins;
DELETE FROM rate_hits;
