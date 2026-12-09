<?php
// Meta WhatsApp webhook. Callback URL: https://api.fashionsnap.in/wa_webhook.php
// GET  = Meta checks the URL once (hub.challenge).  POST = a player sent us a WhatsApp message.
define('LUCKY3', 1);
require __DIR__ . '/lib.php';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
  if (WA_VERIFY !== '' && ($_GET['hub_mode'] ?? '') === 'subscribe' && hash_equals(WA_VERIFY, (string)($_GET['hub_verify_token'] ?? ''))) { echo $_GET['hub_challenge'] ?? ''; exit; }
  http_response_code(403); exit;
}

$raw = file_get_contents('php://input');
// only accept calls really signed by Meta with our app secret
$sig = $_SERVER['HTTP_X_HUB_SIGNATURE_256'] ?? '';
if (WA_APP_SECRET === '' || !hash_equals('sha256=' . hash_hmac('sha256', $raw, WA_APP_SECRET), $sig)) { error_log('WA webhook: bad signature'); http_response_code(403); exit; }

$j = json_decode($raw, true) ?: [];
foreach ($j['entry'] ?? [] as $e) foreach ($e['changes'] ?? [] as $c) foreach ($c['value']['messages'] ?? [] as $m) {
  $from = preg_replace('/\D/', '', (string)($m['from'] ?? ''));
  $text = strtoupper((string)($m['text']['body'] ?? ''));
  if ($from === '' || !preg_match('/LOGIN\D*(\d{6})/', $text, $mm)) {
    if ($from !== '') waText($from, "🙏 Vetrivel! To log in, open the Murugan app and tap \"Login with WhatsApp\".");
    continue;
  }
  $r = q("SELECT * FROM wa_logins WHERE code = ? AND status = 'pending' AND created_at > NOW() - INTERVAL 15 MINUTE ORDER BY id DESC LIMIT 1", [$mm[1]])->fetch();
  if (!$r) { waText($from, 'This login code has expired. Please open the Murugan app and tap "Login with WhatsApp" again.'); continue; }
  $blocked = q('SELECT blocked FROM users WHERE phone = ?', [$from])->fetchColumn();
  if ($blocked) { waText($from, 'Your account is blocked. Please contact support.'); continue; }
  q("UPDATE wa_logins SET status = 'verified', phone = ?, verified_at = NOW() WHERE id = ? AND status = 'pending'", [$from, $r['id']]);
  waText($from, "✅ Login successful! Go back to the Murugan app. 🍀\nIf this wasn't you, ignore this message.");
}
http_response_code(200); echo 'ok';
