<?php
// Shared helpers: database, CORS, JSON replies, login check, India time, game rules
defined('LUCKY3') or exit;
require __DIR__ . '/config.php';
date_default_timezone_set('Asia/Kolkata');

function db(): PDO {
  static $pdo;
  if (!$pdo) {
    $pdo = new PDO('mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4', DB_USER, DB_PASS, [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $pdo->exec("SET time_zone = '+05:30'");
  }
  return $pdo;
}
function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare($sql); $s->execute($p); return $s; }

function cors(): void {
  $o = $_SERVER['HTTP_ORIGIN'] ?? '';
  if (in_array($o, ALLOWED_ORIGINS, true)) {
    header('Access-Control-Allow-Origin: ' . $o);
    header('Vary: Origin');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
  }
  if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }
}
function out($data, int $code = 200): never { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); echo json_encode($data, JSON_UNESCAPED_UNICODE); exit; }
function fail(string $msg, int $code = 400): never { out(['ok' => false, 'error' => $msg], $code); }
function body(): array { static $b; if ($b === null) $b = json_decode(file_get_contents('php://input') ?: '[]', true) ?: []; return $b + $_GET; }
function arg(string $k, $def = null) { return body()[$k] ?? $def; }

// ----- login -----
function user(?string $role = null): array {
  $t = '';
  if (preg_match('/Bearer\s+(\S+)/', $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '', $m)) $t = $m[1];
  elseif (!empty($_GET['token'])) $t = $_GET['token'];        // for file downloads
  if (!$t) fail('Please sign in', 401);
  $u = q('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > NOW()', [hash('sha256', $t)])->fetch();
  if (!$u) fail('Session expired. Please sign in again.', 401);
  if (!empty($u['blocked'])) fail('Your account is blocked. Please contact support.', 403);
  if ($role === 'admin' && $u['role'] !== 'admin') fail('Owner only', 403);
  if ($role === 'analyst' && !in_array($u['role'], ['admin', 'analyst'], true)) fail('Analytics only', 403);
  return $u;
}

// ----- wallet: always change it together with a txns row, inside a transaction -----
function addMoney(int $uid, float $amt, string $type, ?string $ref = null): void {
  q('UPDATE users SET wallet = wallet + ? WHERE id = ?', [$amt, $uid]);
  q('INSERT INTO txns (user_id, type, amount, ref) VALUES (?,?,?,?)', [$uid, $type, $amt, $ref]);
}

// ----- India time -----
function today(): string { return date('Y-m-d'); }
function secsTo(string $day, int $h): int { return strtotime("$day $h:00:00") - time(); }

// ticket price levels ₹12 / ₹25 / ₹60: price and prize grow by the same ratio (exact fractions)
// ticket price levels as [multiply, divide] of the base price/prize. 0 = normal (Single ₹12, Double ₹12, Triple ₹30).
// 1 and 2 are old levels kept only so old tickets still pay correctly. 3 = Triple ₹25 (wins ₹12,500), 4 = Triple ₹60 (wins ₹30,000).
const STAKE = [[1, 1], [25, 12], [5, 1], [5, 6], [2, 1]];
const STAKE_W = [[1, 1], [25, 12], [5, 1], [2, 3], [2, 1]];   // prize ratio per level (Triple ₹25 wins ₹10,000)
const STAKE_OK = [1 => [0], 2 => [0], 3 => [0, 3, 4]];   // which levels each ticket type can be booked at now
function stakePrice(int $n, int $s): int { $k = STAKE[$s] ?? STAKE[0]; return (int)round(PRICE[$n] * $k[0] / $k[1]); }
function stakeWin(int $w, int $s): int { $k = STAKE_W[$s] ?? STAKE_W[0]; return intdiv($w * $k[0], $k[1]); }

// ----- game rules (same as the app's lottery.js) -----
// one ticket line {pos:"AB", v:"35", q:2} against a result like "335"
function lineWin(array $x, string $r): int {
  $hit = [];
  foreach (str_split($x['pos']) as $j => $p) $hit[] = $x['v'][$j] === $r[strpos('ABC', $p)];
  $n = strlen($x['pos']); $w = 0;
  if ($n < 3) { if (!in_array(false, $hit, true)) $w = WIN[$n]; }
  else $w = !in_array(false, $hit, true) ? WIN[3] : ($hit[1] && $hit[2] ? WIN_LAST2 : ($hit[2] ? WIN_LAST1 : 0));
  return stakeWin($w, (int)($x['s'] ?? 0)) * (int)$x['q'];
}

function randomCode(int $len): string { $a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; $s = ''; for ($i = 0; $i < $len; $i++) $s .= $a[random_int(0, strlen($a) - 1)]; return $s; }

function smtpSend(string $to, string $subject, string $html): bool {
  if (empty(SMTP_HOST) || empty(SMTP_USER)) {
    $headers = "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\nFrom: " . MAIL_FROM_NAME . ' <' . MAIL_FROM . ">\r\n";
    return @mail($to, $subject, $html, $headers, '-f' . MAIL_FROM);
  }
  $errno = 0; $errstr = '';
  $s = @fsockopen((SMTP_PORT == 465 ? 'ssl://' : '') . SMTP_HOST, (int)SMTP_PORT, $errno, $errstr, 15);
  if (!$s) return false;
  $read = function() use ($s) {
    $r = '';
    while (!feof($s)) {
      $line = fgets($s, 515);
      $r .= $line;
      if (substr($line, 3, 1) === ' ') break;
    }
    return $r;
  };
  $write = function(string $cmd) use ($s, $read) {
    fputs($s, $cmd . "\r\n");
    return $read();
  };
  $read();
  $write('EHLO ' . (gethostname() ?: 'localhost'));
  if (SMTP_PORT == 587) {
    $write('STARTTLS');
    stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
    $write('EHLO ' . (gethostname() ?: 'localhost'));
  }
  $write('AUTH LOGIN');
  $write(base64_encode(SMTP_USER));
  $write(base64_encode(SMTP_PASS));
  $write('MAIL FROM: <' . MAIL_FROM . '>');
  $write('RCPT TO: <' . $to . '>');
  $write('DATA');
  $msg = "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\nFrom: " . MAIL_FROM_NAME . ' <' . MAIL_FROM . ">\r\nTo: <$to>\r\nSubject: $subject\r\n\r\n$html\r\n.";
  $write($msg);
  $write('QUIT');
  fclose($s);
  return true;
}

defined('BRAND') or define('BRAND', 'Murugan');   // name shown in every email

// ===== Murugan email design: real artwork + gold frame. Works in Gmail, Outlook, Yahoo, Apple Mail (tables + inline styles). =====
// Pictures live on your server in the folder  api.fashionsnap.in/mail/  (m-header.jpg, m-badge.jpg, m-cards.jpg)
defined('APP_URL')  or define('APP_URL', 'https://murugan-vert.vercel.app');
defined('MAIL_IMG') or define('MAIL_IMG', 'https://api.fashionsnap.in/mail/');

function mailShell(string $hero, string $inner, string $preheader = ''): string {
  $f = "font-family:'Trebuchet MS',Arial,sans-serif";
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"></head>'
  . '<body style="margin:0;padding:0;background:#0b031c">'
  . '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#0b031c">' . esc($preheader) . '&#847; &#847; &#847; &#847; &#847; &#847;</div>'
  . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0b031c" style="background:#0b031c"><tr><td align="center" style="padding:24px 10px">'
  . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px"><tr><td bgcolor="#d9a520" style="padding:2px;border-radius:28px;background:#d9a520;background-image:linear-gradient(160deg,#fff1a8,#e3a91c 30%,#8a5a00 55%,#ffd76a 80%,#b97a10)">'
  . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1a0640" style="background:#1a0640;border-radius:26px;overflow:hidden">'
  . '<tr><td style="padding:0;line-height:0"><img src="' . MAIL_IMG . $hero . '" width="600" alt="' . esc(BRAND) . '" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:26px 26px 0 0"></td></tr>'
  . $inner
  . '<tr><td style="padding:6px 0 0;line-height:0"><img src="' . MAIL_IMG . 'm-cards.jpg" width="600" alt="Dear · Kerala · Goa Queen · Sikkim · Punjab" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>'
  . '<tr><td align="center" style="padding:14px 24px 26px;' . $f . '">'
  . '<div style="color:#ffd23f;font-size:15px;font-weight:bold;letter-spacing:.5px">Vetrivel Muruganukku Arogara 🙏</div>'
  . '<div style="height:1px;background:#3b1a7a;margin:12px 40px"></div>'
  . '<div style="color:#9c88cf;font-size:11px;line-height:1.6">' . date('d M Y · g:i A') . ' IST<br>Automatic message from ' . esc(BRAND) . ' · Play responsibly · 18+</div>'
  . '</td></tr></table></td></tr></table></td></tr></table></body></html>';
}

// $title: heading · $big: amount or word · $lines: details ("Label: value" / "Label <b>value</b>" become rows) · $color: #16c784 good, #ff5c7a problem, else gold
function mailHtml(string $title, string $big, array $lines = [], string $color = '#ffd700'): string {
  $GLOBALS['LASTMAIL'] = [$title, $big, $lines];
  $c = strtolower($color); $kind = $c === '#16c784' ? 'good' : ($c === '#ff5c7a' ? 'bad' : 'info');
  $acc = ['good' => '#2ee59d', 'bad' => '#ff6b8a', 'info' => '#ffd23f'][$kind];
  $tag = ['good' => '✦ GREAT NEWS ✦', 'bad' => '✦ UPDATE ✦', 'info' => '✦ NOTIFICATION ✦'][$kind];
  $f = "font-family:'Trebuchet MS',Arial,sans-serif";
  $rows = ''; $notes = '';
  foreach (array_filter($lines, fn($x) => $x !== '') as $x) {
    if (preg_match('/^([^<:]{2,26}):\s*(.+)$/u', $x, $m) || preg_match('/^([^<:]{2,26})\s(<b>.+<\/b>)$/u', $x, $m))
      $rows .= '<tr><td style="padding:11px 18px;color:#bda9ef;font-size:13px;border-top:1px dashed #4a2595;' . $f . '">' . trim($m[1]) . '</td><td align="right" style="padding:11px 18px;color:#ffffff;font-size:15px;font-weight:bold;border-top:1px dashed #4a2595;' . $f . '">' . strip_tags(trim($m[2]), '<b>') . '</td></tr>';
    else $notes .= '<div style="color:#e9defe;font-size:14px;line-height:1.6;margin-top:6px">' . $x . '</div>';
  }
  $inner =
    '<tr><td align="center" style="padding:6px 28px 0;' . $f . '">'
    . '<div style="color:' . $acc . ';font-size:11px;font-weight:bold;letter-spacing:4px">' . $tag . '</div>'
    . '<div style="font-family:Georgia,\'Times New Roman\',serif;font-style:italic;font-weight:bold;font-size:30px;line-height:1.2;color:#ffffff;margin-top:8px">' . $title . '</div>'
    . '</td></tr>'
    . '<tr><td align="center" style="padding:20px 28px 6px">'
    . '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="' . $acc . '" style="padding:2px;border-radius:22px;background:' . $acc . ';background-image:linear-gradient(135deg,#ffffff,' . $acc . ' 40%,' . $acc . ' 70%,#ffffff)">'
    . '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#12042f" style="padding:16px 44px;border-radius:20px;background:#12042f;background-image:radial-gradient(ellipse at top,#3a1680,#12042f 70%)">'
    . '<div style="' . $f . ';font-size:46px;line-height:1;font-weight:bold;color:' . $acc . ';letter-spacing:1px">' . $big . '</div>'
    . '</td></tr></table></td></tr></table>'
    . ($notes ? '<div style="padding:10px 6px 0;' . $f . '">' . $notes . '</div>' : '')
    . '</td></tr>'
    . ($rows ? '<tr><td style="padding:18px 28px 4px">'
      . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#240b57" style="background:#240b57;border-radius:16px;border:1px solid #5b2fb0">'
      . '<tr><td colspan="2" style="padding:12px 18px;color:#ffd23f;font-size:12px;font-weight:bold;letter-spacing:3px;' . $f . '">🎟&nbsp; DETAILS</td></tr>' . $rows . '</table></td></tr>' : '')
    . '<tr><td align="center" style="padding:24px 28px 14px">'
    . '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#ffc21f" style="border-radius:99px;background:#ffc21f;background-image:linear-gradient(180deg,#fff27a,#ffcf1f 45%,#f0a000);box-shadow:0 5px 0 #a56200">'
    . '<a href="' . APP_URL . '" style="display:inline-block;padding:15px 42px;' . $f . ';font-size:17px;font-weight:bold;color:#3a1400;text-decoration:none;letter-spacing:.5px">Open ' . esc(BRAND) . ' App&nbsp; ›</a>'
    . '</td></tr></table></td></tr>';
  return mailShell('m-header.jpg', $inner, strip_tags($title) . ' · ' . strip_tags($big));
}

// login code email: the Murugan Lucky Draw badge and the code in gold boxes
function codeHtml(string $code): string {
  $f = "font-family:'Trebuchet MS',Arial,sans-serif"; $boxes = '';
  foreach (str_split($code) as $d) $boxes .= '<td style="padding:0 4px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#e3a91c" style="padding:2px;border-radius:14px;background:#e3a91c;background-image:linear-gradient(160deg,#fff1a8,#e3a91c 45%,#8a5a00)"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" valign="middle" width="44" height="58" bgcolor="#12042f" style="width:44px;height:58px;border-radius:12px;background:#12042f;' . $f . ';font-size:30px;font-weight:bold;color:#ffd23f">' . $d . '</td></tr></table></td></tr></table></td>';
  $inner = '<tr><td align="center" style="padding:4px 28px 0;' . $f . '">'
    . '<div style="color:#ffd23f;font-size:11px;font-weight:bold;letter-spacing:4px">✦ SIGN IN ✦</div>'
    . '<div style="font-family:Georgia,\'Times New Roman\',serif;font-style:italic;font-weight:bold;font-size:30px;color:#ffffff;margin-top:8px">Your login code</div>'
    . '<div style="color:#c9b8f2;font-size:14px;margin-top:6px">Type this code in the ' . esc(BRAND) . ' app</div>'
    . '</td></tr>'
    . '<tr><td align="center" style="padding:22px 10px 8px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>' . $boxes . '</tr></table></td></tr>'
    . '<tr><td align="center" style="padding:10px 28px 22px;' . $f . '">'
    . '<div style="display:inline-block;padding:7px 16px;border-radius:99px;background:#2a0d63;color:#ffd23f;font-size:13px;font-weight:bold">⏱ Valid for 10 minutes</div>'
    . '<div style="color:#9c88cf;font-size:12px;line-height:1.6;margin-top:14px">Never share this code with anyone.<br>Didn\'t ask for it? Just ignore this email.</div>'
    . '</td></tr>';
  return mailShell('m-badge.jpg', $inner, 'Your ' . BRAND . ' login code is ' . $code);
}

function sendCode(string $email, string $code): bool {
  $subject = 'Your ' . BRAND . ' sign-in code: ' . $code;
  $html = codeHtml($code);
  if (SMTP_USER !== '') return smtpSend($email, $subject, $html);
  $headers = "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\nFrom: " . BRAND . ' <' . MAIL_FROM . ">\r\n";
  return @mail($email, '=?UTF-8?B?' . base64_encode($subject) . '?=', $html, $headers, '-f' . MAIL_FROM);
}

// ================= emails =================

// Who gets the owner alerts: set in Admin -> Settings ("Alert emails to"); falls back to the first ADMIN_EMAILS address.
function alertEmail(): string {
  $st = is_file(__DIR__ . '/settings.json') ? (json_decode((string)file_get_contents(__DIR__ . '/settings.json'), true) ?: []) : [];
  $e = trim((string)($st['alert_email'] ?? ''));
  if ($e === '' && defined('ALERT_EMAIL')) $e = ALERT_EMAIL;
  if ($e === '') $e = ADMIN_EMAILS[0] ?? '';
  return filter_var($e, FILTER_VALIDATE_EMAIL) ? $e : '';
}
function winMailMin(): int {   // players are emailed about wins of this amount or more (0 = every win)
  $st = is_file(__DIR__ . '/settings.json') ? (json_decode((string)file_get_contents(__DIR__ . '/settings.json'), true) ?: []) : [];
  return max(0, (int)($st['win_mail_min'] ?? 0));
}
function rs($n): string { return '₹' . number_format((float)$n, ((float)$n == (int)$n) ? 0 : 2); }
function esc($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function drawName(string $lot, int $h): string { return $lot . ' ' . date('g A', mktime($h, 0)); }

function mailSend(string $to, string $subject, string $html): bool {
  if (!filter_var($to, FILTER_VALIDATE_EMAIL)) return false;
  if (SMTP_USER !== '') return smtpSend($to, $subject, $html);
  $from = defined('NOTIFY_FROM') ? NOTIFY_FROM : MAIL_FROM;
  $headers = "MIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\nFrom: " . BRAND . ' <' . $from . ">\r\n";
  return @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $html, $headers, '-f' . $from);
}
// queue an email; all queued emails go out AFTER the reply is sent, so buttons in the app stay fast
function mailLater(string $to, string $subject, string $html): void {
  static $queued = false; global $MAILQ;
  if ($to === '') return;
  $MAILQ[] = [$to, $subject, $html];
  if (!$queued) { $queued = true; register_shutdown_function(function () {
    global $MAILQ; if (function_exists('fastcgi_finish_request')) @fastcgi_finish_request();
    @set_time_limit(120); foreach ((array)$MAILQ as [$t, $s, $h]) { try { mailSend($t, $s, $h); } catch (Throwable $e) { error_log('mail: ' . $e->getMessage()); } }
  }); }
}
// every player update: email (if they have one) + bell item + phone notification
function toPlayer(int $uid, string $subject, string $html, string $tab = 'wallet'): void {
  $e = q('SELECT email FROM users WHERE id = ?', [$uid])->fetchColumn(); if ($e) mailLater($e, $subject, $html);
  [, $big, $lines] = $GLOBALS['LASTMAIL'] ?? ['', '', []];
  $body = trim(html_entity_decode(strip_tags(implode(' · ', array_filter((array)$lines))), ENT_QUOTES, 'UTF-8'));
  notify($uid, $subject, str_replace(['You will get an email as soon as it is added to your wallet.', 'reply with a screenshot of the payment'], ['We will tell you as soon as it is added to your wallet.', 'contact support with a screenshot of the payment'], $body), $tab);
}
function toOwner(string $subject, string $html): void { mailLater(alertEmail(), $subject, $html); }

// after a result is published: wins + a result alert to everyone who had a ticket in that draw
function mailResult(string $lot, int $h, string $digits, array $wins, string $day = ''): void {
  $dn = drawName($lot, $h); $big = []; $won = [];
  foreach ($wins as [$uid, $code, $w, $held]) {
    if ($w > 0) { toPlayer($uid, "You won " . rs($w) . " in $dn 🎉", mailHtml('Congratulations, you won!', rs($w), ["$dn result: <b>$digits</b>", "Ticket <b>" . esc($code) . "</b>", 'The money is already in your wallet.'], '#16c784'), 'tickets'); $won[$uid] = 1; }
    if ($held > 0) {
      toPlayer($uid, "Big win " . rs($held) . " in $dn 🏆", mailHtml('Big win! 🏆', rs($held), ["$dn result: <b>$digits</b>", "Ticket <b>" . esc($code) . "</b>", 'Wins this big are checked by the owner. You will get an email as soon as it is added to your wallet.'], '#16c784'), 'tickets');
      $big[] = esc($code) . ' · ' . rs($held); $won[$uid] = 1;
    }
  }
  if ($day !== '') foreach (q('SELECT DISTINCT user_id FROM tickets WHERE day = ? AND lot = ? AND h = ?', [$day, $lot, $h])->fetchAll(PDO::FETCH_COLUMN) as $uid)
    if (empty($won[(int)$uid])) notify((int)$uid, "$dn result: $digits", 'No win this time. Better luck in the next draw! 🍀', 'tickets');
  if ($big) toOwner('Big win to approve: ' . count($big) . " in $dn", mailHtml('Big win waiting for you', count($big) . ' ticket' . (count($big) > 1 ? 's' : ''), array_merge(["$dn result: <b>$digits</b>"], $big, ['Open Admin → Big wins to approve or reject.'])));
}


require_once __DIR__ . '/push.php';

// ===== Referral + withdrawal rules =====
defined('REF_EVERY')    or define('REF_EVERY', 5);      // inviter gets REF_BONUS for every 5 friends who join
defined('MIN_RECHARGE') or define('MIN_RECHARGE', 200); // smallest recharge
defined('WD_PCT')       or define('WD_PCT', 60);        // players can withdraw this % of their winnings
function refCount(int $uid): int { return (int)q('SELECT COUNT(*) FROM referrals WHERE referrer_id = ?', [$uid])->fetchColumn(); }
// Withdrawal unlocks after: 1) a recharge of MIN_RECHARGE+ is approved, 2) a game is played after that recharge.
// Then the player can take out WD_PCT% of all winnings (minus what was already taken), never more than the wallet.
function wdInfo(int $uid, float $wallet): array {
  $rc = q("SELECT MAX(COALESCE(decided_at, created_at)) FROM recharges WHERE user_id = ? AND status = 'added' AND amount >= ?", [$uid, MIN_RECHARGE])->fetchColumn();
  $wins = (float)q("SELECT COALESCE(SUM(amount),0) FROM txns WHERE user_id = ? AND type = 'win'", [$uid])->fetchColumn();
  $taken = (float)q("SELECT COALESCE(SUM(amount),0) FROM withdrawals WHERE user_id = ? AND status IN ('pending','paid')", [$uid])->fetchColumn();
  $max = max(0, min($wallet, floor($wins * WD_PCT / 100 - $taken)));
  $need = null;
  if (!$rc) $need = 'recharge';
  elseif (!q("SELECT 1 FROM txns WHERE user_id = ? AND type = 'bet' AND created_at >= ? LIMIT 1", [$uid, $rc])->fetch()) $need = 'play';
  return ['need' => $need, 'max' => $need ? 0 : $max, 'wins' => $wins, 'pct' => WD_PCT, 'min_recharge' => MIN_RECHARGE];
}


// ===== WhatsApp login codes (Meta WhatsApp Cloud API) =====
// Real values live in wa_config.php (kept only on the server, never in GitHub) or config.php
if (is_file(__DIR__ . '/wa_config.php')) require_once __DIR__ . '/wa_config.php';
defined('WA_TOKEN')    or define('WA_TOKEN', '');
defined('WA_PHONE_ID') or define('WA_PHONE_ID', '');
defined('WA_TEMPLATE') or define('WA_TEMPLATE', 'murugan_login');
defined('WA_LANG')     or define('WA_LANG', 'en');
defined('WA_VER')      or define('WA_VER', 'v21.0');

// 10-digit Indian mobile (with or without +91 / 0) -> 91XXXXXXXXXX, or '' if it is not valid
function normPhone(string $p): string {
  $d = preg_replace('/\D/', '', $p);
  if (strlen($d) === 12 && str_starts_with($d, '91')) $d = substr($d, 2);
  if (strlen($d) === 11 && $d[0] === '0') $d = substr($d, 1);
  return preg_match('/^[6-9]\d{9}$/', $d) ? '91' . $d : '';
}

// send the 6-digit code with the approved Authentication template (copy-code button)
function waOtp(string $phone, string $code): bool {
  if (WA_TOKEN === '' || WA_PHONE_ID === '') { error_log('WA OTP: WA_TOKEN / WA_PHONE_ID missing in config.php'); return false; }
  $body = ['messaging_product' => 'whatsapp', 'recipient_type' => 'individual', 'to' => $phone, 'type' => 'template',
    'template' => ['name' => WA_TEMPLATE, 'language' => ['code' => WA_LANG], 'components' => [
      ['type' => 'body', 'parameters' => [['type' => 'text', 'text' => $code]]],
      ['type' => 'button', 'sub_type' => 'url', 'index' => '0', 'parameters' => [['type' => 'text', 'text' => $code]]],
    ]]];
  $ch = curl_init('https://graph.facebook.com/' . WA_VER . '/' . WA_PHONE_ID . '/messages');
  curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 8,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . WA_TOKEN, 'Content-Type: application/json'], CURLOPT_POSTFIELDS => json_encode($body)]);
  $res = curl_exec($ch); $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); $err = curl_error($ch); curl_close($ch);
  $j = json_decode((string)$res, true);
  if ($http !== 200 || empty($j['messages'][0]['id'])) { error_log('WA OTP failed (' . $http . ') ' . ($err ?: $res)); return false; }
  return true;
}

// simple rate limit: at most $max hits for $key in the last $secs seconds
function rateOk(string $key, int $max, int $secs): bool {
  q('DELETE FROM rate_hits WHERE at < NOW() - INTERVAL 1 DAY AND RAND() < 0.05');
  $n = (int)q('SELECT COUNT(*) FROM rate_hits WHERE k = ? AND at > NOW() - INTERVAL ' . (int)$secs . ' SECOND', [$key])->fetchColumn();
  if ($n >= $max) return false;
  q('INSERT INTO rate_hits (k) VALUES (?)', [substr($key, 0, 120)]);
  return true;
}

// how a player is shown: email if they have one, else +91 number; masked versions for other players
function who(array $u): string { $w = !empty($u['email']) ? $u['email'] : '+' . ($u['phone'] ?? ''); return !empty($u['name']) ? $u['name'] . ' (' . $w . ')' : $w; }
function maskWho(array $u): string {
  if (!empty($u['email'])) { [$n, $d] = explode('@', $u['email']) + [1 => '']; return substr($n, 0, 1) . '***@' . $d; }
  $p = (string)($u['phone'] ?? ''); return $p ? '+91 ' . substr($p, 2, 2) . '******' . substr($p, -2) : '';
}
// a new phone-only account with no money and no activity can be joined to an old email account
function linkable(array $u): bool {
  if (empty($u['phone']) || !empty($u['email']) || ($u['role'] ?? '') !== 'player' || (float)$u['wallet'] != 0) return false;
  $id = (int)$u['id'];
  return !q('SELECT 1 FROM txns WHERE user_id = ? LIMIT 1', [$id])->fetch() && !q('SELECT 1 FROM referrals WHERE referee_id = ? OR referrer_id = ? LIMIT 1', [$id, $id])->fetch()
    && !q('SELECT 1 FROM recharges WHERE user_id = ? LIMIT 1', [$id])->fetch();
}


// ===== WhatsApp "message us to log in" (no template needed: the player writes first) =====
defined('WA_NUMBER')     or define('WA_NUMBER', '918148948916');   // business number players send the login message to
defined('WA_VERIFY')     or define('WA_VERIFY', '');                // webhook verify token (same text typed in Meta > Webhooks)
defined('WA_APP_SECRET') or define('WA_APP_SECRET', '');            // Meta app secret: proves a webhook call really came from Meta

// free-text reply; allowed because the player messaged us in the last 24 hours
function waText(string $to, string $text): bool {
  if (WA_TOKEN === '' || WA_PHONE_ID === '') return false;
  $ch = curl_init('https://graph.facebook.com/' . WA_VER . '/' . WA_PHONE_ID . '/messages');
  curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . WA_TOKEN, 'Content-Type: application/json'],
    CURLOPT_POSTFIELDS => json_encode(['messaging_product' => 'whatsapp', 'to' => $to, 'type' => 'text', 'text' => ['body' => $text]])]);
  $res = curl_exec($ch); $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  if ($http !== 200) error_log('WA text failed (' . $http . ') ' . $res);
  return $http === 200;
}

// sign a player in by phone (91XXXXXXXXXX): finds or creates the account, returns token + whether it is new
function phoneLogin(string $phone): array {
  $u = q('SELECT * FROM users WHERE phone = ?', [$phone])->fetch();
  if ($u && !empty($u['blocked'])) fail('Your account is blocked. Please contact support.', 403);
  $isNew = false;
  if (!$u) {
    $isNew = true;
    do { $rc = 'L3' . randomCode(6); } while (q('SELECT 1 FROM users WHERE ref_code = ?', [$rc])->fetch());
    q("INSERT INTO users (phone, role, ref_code) VALUES (?, 'player', ?)", [$phone, $rc]);
    $uid = (int)db()->lastInsertId();
    toOwner('New player: +' . $phone, mailHtml('New player joined', esc('+' . $phone), ['Signed up with WhatsApp just now.']));
  } else $uid = (int)$u['id'];
  $token = bin2hex(random_bytes(32));
  q('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, NOW() + INTERVAL 30 DAY)', [hash('sha256', $token), $uid]);
  return ['token' => $token, 'role' => $u['role'] ?? 'player', 'new' => $isNew];
}

// ---------- mobile + password login ----------
function pwOk(string $pw): void {
  if (strlen($pw) < 6) fail('Password must be at least 6 characters');
  if (strlen($pw) > 72) fail('Password is too long');
}
function newSession(int $uid): string {
  $token = bin2hex(random_bytes(32));
  q('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, NOW() + INTERVAL 30 DAY)', [hash('sha256', $token), $uid]);
  return $token;
}
// start a WhatsApp check: the app shows "MURUGAN VERIFY 123456" (sign up) or "MURUGAN RESET 123456" (forgot password)
function waBegin(string $purpose, string $phone, array $extra = []): array {
  $ip = $_SERVER['REMOTE_ADDR'] ?? '';
  if (!rateOk('wa:' . $phone, 6, 3600) || !rateOk('waip:' . $ip, 20, 3600)) fail('Too many tries. Please try again later.');
  q("DELETE FROM wa_logins WHERE created_at < NOW() - INTERVAL 1 DAY");
  q("DELETE FROM wa_logins WHERE want_phone = ? AND status = 'pending'", [$phone]);   // only the newest code works
  do { $code = (string)random_int(100000, 999999); } while (q("SELECT 1 FROM wa_logins WHERE code = ? AND status = 'pending' AND created_at > NOW() - INTERVAL 15 MINUTE", [$code])->fetch());
  $nonce = bin2hex(random_bytes(24));
  q('INSERT INTO wa_logins (code, nonce_hash, purpose, want_phone, new_name, new_pass) VALUES (?, ?, ?, ?, ?, ?)',
    [$code, hash('sha256', $nonce), $purpose, $phone, $extra['new_name'] ?? null, $extra['new_pass'] ?? null]);
  return ['ok' => true, 'nonce' => $nonce, 'number' => WA_NUMBER, 'text' => 'MURUGAN ' . strtoupper($purpose) . ' ' . $code];
}
