-- Run ONCE in phpMyAdmin (database of api.fashionsnap.in) before using WhatsApp login.
ALTER TABLE users MODIFY email VARCHAR(190) NULL,
  ADD COLUMN phone VARCHAR(15) NULL UNIQUE AFTER email;
ALTER TABLE otps MODIFY email VARCHAR(190) NULL,
  ADD COLUMN phone VARCHAR(15) NULL AFTER email,
  ADD INDEX (phone);
CREATE TABLE IF NOT EXISTS rate_hits (
  id INT AUTO_INCREMENT PRIMARY KEY,
  k VARCHAR(120) NOT NULL,
  at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (k, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- WhatsApp "send a message to log in" (run once; safe to run again)
CREATE TABLE IF NOT EXISTS wa_logins (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code CHAR(6) NOT NULL,
  nonce_hash CHAR(64) NOT NULL,
  phone VARCHAR(15) NULL,
  status ENUM('pending','verified','used') NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  verified_at DATETIME NULL,
  INDEX (code, status), INDEX (nonce_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
