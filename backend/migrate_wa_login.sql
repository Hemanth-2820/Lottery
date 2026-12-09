USE a177262b_digit;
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
