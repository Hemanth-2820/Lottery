<?php
// Meta WhatsApp webhook. Callback URL: https://api.fashionsnap.in/wa_webhook.php
// GET  = Meta checks the URL once (hub.challenge).  POST = a player sent us a WhatsApp message.
// The player sends "MURUGAN VERIFY 123456" (sign up) or "MURUGAN RESET 123456" (forgot password)
// from their own WhatsApp: that proves the mobile number is theirs.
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
  if ($from === '') continue;
  if (!preg_match('/(LOGIN|VERIFY|RESET)\D*(\d{6})/', $text, $mm)) {
    waText($from, "🙏 Vetrivel! Open the Murugan app to login.");
    continue;
  }
  $purpose = strtolower($mm[1]);
  $r = q("SELECT * FROM wa_logins WHERE code = ? AND purpose = ? AND status = 'pending' AND created_at > NOW() - INTERVAL 15 MINUTE ORDER BY id DESC LIMIT 1", [$mm[2], $purpose])->fetch();
  if (!$r) { waText($from, 'This code has expired. Please open the Murugan app and try again.'); continue; }
  // the message must come from the same number the player typed in the app
  if ((string)$r['want_phone'] !== $from) {
    $w = (string)$r['want_phone'];
    waText($from, "⚠️ You sent this from +" . substr($from, 0, 2) . ' ' . substr($from, 2, 5) . ' ' . substr($from, 7) . ", but the code is for +" . substr($w, 0, 2) . ' ' . substr($w, 2, 5) . ' ' . substr($w, 7) . ".\n\nIf you have 2 WhatsApps (normal + Business), open the one that has +" . substr($w, 0, 2) . ' ' . substr($w, 2, 5) . ' ' . substr($w, 7) . " and send the code from there.");
    continue;
  }
  $blocked = q('SELECT blocked FROM users WHERE phone = ?', [$from])->fetchColumn();
  if ($blocked) { waText($from, 'Your account is blocked. Please contact support.'); continue; }
  q("UPDATE wa_logins SET status = 'verified', phone = ?, verified_at = NOW() WHERE id = ? AND status = 'pending'", [$from, $r['id']]);
  waText($from, $purpose === 'reset'
    ? "✅ Number verified! Go back to the Murugan app and set your new password. 🔑\nIf this wasn't you, ignore this message."
    : ($purpose === 'login' ? "✅ Login successful! Go back to the Murugan app. 🍀" : "✅ Number verified! Go back to the Murugan app. Your account is ready. 🍀"));
}
http_response_code(200); echo 'ok';
