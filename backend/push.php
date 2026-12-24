<?php
// Phone notifications (Web Push) + the in-app bell list. No extra libraries: plain PHP openssl + curl.
// Keys are made by the server itself the first time and saved in push_keys.php (never in GitHub).
defined('LUCKY3') or exit;

function b64u(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
function b64ud(string $s): string { return (string)base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4)); }

// raw 65-byte P-256 point -> PEM public key (so openssl can use it)
function p256Pem(string $raw): string {
  $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $raw;
  return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
}
function ecRawPub($key): string {
  $d = openssl_pkey_get_details($key)['ec'];
  return "\x04" . str_pad($d['x'], 32, "\0", STR_PAD_LEFT) . str_pad($d['y'], 32, "\0", STR_PAD_LEFT);
}
function newEcKey() {
  $k = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
  if (!$k) throw new RuntimeException('openssl EC keys not available');
  return $k;
}

// VAPID keys: made once, kept in push_keys.php next to this file
function vapid(): array {
  static $v = null; if ($v) return $v;
  $f = __DIR__ . '/push_keys.php';
  if (is_file($f)) { $v = require $f; if (!empty($v['pem']) && !empty($v['pub'])) return $v; }
  $k = newEcKey(); openssl_pkey_export($k, $pem);
  $v = ['pem' => $pem, 'pub' => b64u(ecRawPub($k))];
  file_put_contents($f, "<?php // Web Push keys, made by the server. Keep private. Deleting this file means everyone must allow notifications again.\nreturn " . var_export($v, true) . ";\n", LOCK_EX);
  @chmod($f, 0600);
  return $v;
}

// ES256 signature: openssl gives DER, JWT needs raw r||s (64 bytes)
function derToRaw(string $der): string {
  $o = 3; $rl = ord($der[$o]); $r = substr($der, $o + 1, $rl); $o += 1 + $rl + 1; $sl = ord($der[$o]); $s = substr($der, $o + 1, $sl);
  return str_pad(ltrim($r, "\0"), 32, "\0", STR_PAD_LEFT) . str_pad(ltrim($s, "\0"), 32, "\0", STR_PAD_LEFT);
}
function vapidJwt(string $endpoint): string {
  $u = parse_url($endpoint); $aud = $u['scheme'] . '://' . $u['host'] . (isset($u['port']) ? ':' . $u['port'] : '');
  $sub = 'mailto:' . (filter_var(alertEmail(), FILTER_VALIDATE_EMAIL) ? alertEmail() : 'admin@example.com');
  $in = b64u(json_encode(['typ' => 'JWT', 'alg' => 'ES256'])) . '.' . b64u(json_encode(['aud' => $aud, 'exp' => time() + 12 * 3600, 'sub' => $sub]));
  openssl_sign($in, $sig, vapid()['pem'], OPENSSL_ALGO_SHA256);
  return $in . '.' . b64u(derToRaw($sig));
}

// RFC 8291 "aes128gcm" encryption of one message for one phone
function pushEncrypt(string $payload, string $p256dh, string $auth): string {
  $ua = b64ud($p256dh); $secret = b64ud($auth);
  if (strlen($ua) !== 65 || strlen($secret) < 16) throw new RuntimeException('bad subscription keys');
  $eph = newEcKey(); $as = ecRawPub($eph);
  $shared = openssl_pkey_derive(openssl_pkey_get_public(p256Pem($ua)), $eph, 32);
  if ($shared === false) throw new RuntimeException('ecdh failed');
  $prkKey = hash_hmac('sha256', $shared, $secret, true);
  $ikm = hash_hmac('sha256', "WebPush: info\0" . $ua . $as . "\x01", $prkKey, true);
  $salt = random_bytes(16);
  $prk = hash_hmac('sha256', $ikm, $salt, true);
  $cek = substr(hash_hmac('sha256', "Content-Encoding: aes128gcm\0\x01", $prk, true), 0, 16);
  $nonce = substr(hash_hmac('sha256', "Content-Encoding: nonce\0\x01", $prk, true), 0, 12);
  $ct = openssl_encrypt($payload . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag);
  return $salt . pack('N', 4096) . chr(65) . $as . $ct . $tag;
}

// save a bell item and queue the phone notification; sent after the reply, so the app stays fast
function notify(int $uid, string $title, string $body = '', string $tab = 'home'): void {
  $title = mb_substr(trim(strip_tags($title)), 0, 120); $body = mb_substr(trim(strip_tags($body)), 0, 300);
  try { q('INSERT INTO notifications (user_id, title, body, tab) VALUES (?,?,?,?)', [$uid, $title, $body, $tab]); $id = (int)db()->lastInsertId(); }
  catch (Throwable $e) { error_log('notify: ' . $e->getMessage()); return; }
  static $queued = false; global $PUSHQ;
  $PUSHQ[] = [$uid, json_encode(['id' => $id, 'title' => $title, 'body' => $body, 'tab' => $tab], JSON_UNESCAPED_UNICODE)];
  if (!$queued) { $queued = true; register_shutdown_function(function () {
    global $PUSHQ; if (function_exists('fastcgi_finish_request')) @fastcgi_finish_request();
    @set_time_limit(120); try { pushSend((array)$PUSHQ); } catch (Throwable $e) { error_log('push: ' . $e->getMessage()); }
  }); }
}

// send [[uid, json], ...] to every phone those players allowed; dead phones are removed
function pushSend(array $items): void {
  if (!$items || !function_exists('curl_multi_init')) return;
  $jobs = [];
  foreach ($items as [$uid, $json]) {
    foreach (q('SELECT id, endpoint, p256dh, auth FROM push_subs WHERE user_id = ?', [$uid])->fetchAll() as $s) {
      try { $jobs[] = [$s['id'], $s['endpoint'], pushEncrypt($json, $s['p256dh'], $s['auth'])]; }
      catch (Throwable $e) { q('DELETE FROM push_subs WHERE id = ?', [$s['id']]); }
    }
  }
  $k = 'k=' . vapid()['pub'];
  foreach (array_chunk($jobs, 50) as $batch) {
    $mh = curl_multi_init(); $hs = [];
    foreach ($batch as [$sid, $ep, $body]) {
      $ch = curl_init($ep);
      curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_HTTPHEADER => ['Content-Type: application/octet-stream', 'Content-Encoding: aes128gcm', 'TTL: 86400', 'Urgency: high', 'Authorization: vapid t=' . vapidJwt($ep) . ', ' . $k]]);
      curl_multi_add_handle($mh, $ch); $hs[] = [$sid, $ch];
    }
    do { $st = curl_multi_exec($mh, $run); if ($run) curl_multi_select($mh, 1); } while ($run && $st === CURLM_OK);
    foreach ($hs as [$sid, $ch]) {
      $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
      if ($code === 404 || $code === 410) q('DELETE FROM push_subs WHERE id = ?', [$sid]);       // phone uninstalled / blocked
      elseif ($code >= 200 && $code < 300) q('UPDATE push_subs SET last_ok = NOW() WHERE id = ?', [$sid]);
      else error_log("push $sid: HTTP $code " . substr((string)curl_multi_getcontent($ch), 0, 200));
      curl_multi_remove_handle($mh, $ch); curl_close($ch);
    }
    curl_multi_close($mh);
  }
}
