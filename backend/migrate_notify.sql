-- Notifications: the bell list in the app + phone push subscriptions. Run ONCE in phpMyAdmin -> SQL.
USE a177262b_digit;
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(300) NOT NULL DEFAULT '',
  tab VARCHAR(20) NOT NULL DEFAULT 'home',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at DATETIME NULL,
  INDEX (user_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS push_subs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  endpoint VARCHAR(500) NOT NULL,
  endpoint_hash CHAR(64) NOT NULL,
  p256dh VARCHAR(120) NOT NULL,
  auth VARCHAR(40) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_ok DATETIME NULL,
  UNIQUE KEY (endpoint_hash), INDEX (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
