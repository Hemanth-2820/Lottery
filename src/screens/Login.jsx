import React, { useEffect, useRef, useState } from 'react'
import { LIVE, api, setToken } from '../lib/api.js'
import './login.css'

// Murugan sign-in, built from separate pieces so every part can move:
// glowing stage background with light rays and sparkles, Lord Murugan header floating,
// the 5 lottery cards popping in, the "Murugan Lucky Draw" badge with floating balls,
// and a glass login card: mobile number + password. Sign up and Forgot password prove the number on WhatsApp
// (the player sends one message with a code from that number).
const A = import.meta.env.BASE_URL + 'art/'
const CARDS = ['dear', 'kerala', 'goa', 'sikkim', 'punjab']
const BALLS = [[3, '6%', '8%', 2.4], [7, '84%', '4%', 2.9], [2, '0%', '58%', 3.2], [5, '88%', '56%', 2.6]]   // [number, left, top, seconds]
const SPARK = [...Array(26)].map((_, i) => ({ '--x': (i * 37 + 7) % 100 + '%', '--t': 5 + (i * 13) % 6 + 's', '--dl': -((i * 29) % 90) / 10 + 's', '--s': 2 + (i * 7) % 3 + 'px' }))

// firework of gold glitter when the code is right
function Burst() {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current, x = c.getContext('2d'), D = Math.min(devicePixelRatio || 1, 2)
    const W = c.clientWidth, H = c.clientHeight; c.width = W * D; c.height = H * D; x.scale(D, D)
    const cols = ['#fff6c2', '#ffd23f', '#ff9a1f', '#ff4fd8', '#5ef0ff', '#ffffff'], P = []
    for (let i = 0; i < 180; i++) { const a = Math.random() * 7, v = 2 + Math.random() * 7; P.push({ x: W / 2, y: H / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, l: 1, d: .012 + Math.random() * .015, r: 1 + Math.random() * 2, c: cols[i % 6] }) }
    let raf
    const loop = () => {
      x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'lighter'
      let alive = 0
      for (const p of P) { if (p.l <= 0) continue; alive++; p.vx *= .96; p.vy = p.vy * .96 + .08; p.x += p.vx; p.y += p.vy; p.l -= p.d
        x.globalAlpha = p.l * .3; x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, p.r * 2.5, 0, 7); x.fill(); x.globalAlpha = p.l; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 7); x.fill() }
      x.globalAlpha = 1; if (alive) raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} className="mg-burst" />
}

const WA_ICON = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.4 0 .5l-.4.6-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.2.5.1.6 0l.9-1c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3.1.2.1.7-.1 1.4Z" /></svg>
const PH_ICON = <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></svg>
const KEY_ICON = <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>
const USER_ICON = <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 5-5.5 8-5.5s6.5 1.5 8 5.5" /></svg>
const fmt = n => '+' + n.slice(0, 2) + ' ' + n.slice(2, 7) + ' ' + n.slice(7)

export default function Login({ onLogin }) {
  // mode: login (mobile + password) | signup | forgot | wait (send the WhatsApp message) | newpw (forgot: type new password)
  const [mode, setMode] = useState('login')
  const [ph, setPh] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [name, setName] = useState(''), [show, setShow] = useState(false)
  const [wa, setWa] = useState(null)               // {nonce, number, text, kind: 'verify'|'reset'}
  const [state, setState] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const [noPw, setNoPw] = useState(false)
  const [typing, setTyping] = useState(false), card = useRef(), [loggedPh, setLoggedPh] = useState('')
  const tm = useRef(), poll = useRef(), checking = useRef(false), firstRef = useRef()
  const say = m => { setMsg(m); clearTimeout(tm.current); tm.current = setTimeout(() => setMsg(''), 3200) }
  const waLink = w => 'https://wa.me/' + w.number + '?text=' + encodeURIComponent(w.text)
  const isAndroid = /android/i.test(navigator.userAgent)
  // Android: open a chosen app (normal WhatsApp or WhatsApp Business), for phones that have both
  const openPkg = (w, pkg) => { window.location.href = 'intent://send?phone=' + w.number + '&text=' + encodeURIComponent(w.text) + '#Intent;scheme=whatsapp;package=' + pkg + ';S.browser_fallback_url=' + encodeURIComponent(waLink(w)) + ';end' }
  const openWa = w => { try { window.location.href = waLink(w) } catch { window.open(waLink(w), '_blank') } }
  const digits = ph.replace(/\D/g, '').slice(-10)
  const go = m => { setNoPw(false); setMode(m); setPw(''); setPw2(''); setWa(null); setState(''); setTimeout(() => firstRef.current?.focus(), 150) }

  const done = r => {
    setToken(r.token)
    if (r.new && !r.name) { setLoggedPh(r.phone); setName(''); setMode('name'); setTimeout(() => firstRef.current?.focus(), 300); return }
    try { r.name ? localStorage.setItem('l3name', r.name) : localStorage.removeItem('l3name') } catch {}
    setState('ok'); setTimeout(() => onLogin(r.phone), 1200)
  }
  const run = (fn, e) => { if (e) e.preventDefault(); if (busy) return; const err = fn(); if (typeof err === 'string') return say(err) }
  const phErr = () => !/^[6-9]\d{9}$/.test(digits) ? 'Enter your 10-digit mobile number' : ''
  const pwErr = () => pw.length < 6 ? 'Password must be at least 6 characters' : pw !== pw2 ? 'Both passwords must match' : ''
  const call = (a, d, then) => { setBusy(true); api(a, d).then(then, x => say(x.message)).finally(() => setBusy(false)) }

  const doLogin = () => phErr() || (pw ? (setBusy(true), api('login', { phone: digits, password: pw }).then(done, x => { say(x.message); setNoPw(/no password/i.test(x.message)) }).finally(() => setBusy(false))) : 'Enter your password')
  const doSignup = () => (name.trim().length < 2 ? 'Enter your name' : '') || phErr() || pwErr() ||
    call('register', { name: name.trim(), phone: digits, password: pw }, r => { setWa({ ...r, kind: 'verify' }); setMode('wait'); if (!isAndroid) openWa(r) })
  const doForgot = () => phErr() || call('forgot', { phone: digits }, r => { setWa({ ...r, kind: 'reset' }); setMode('wait'); if (!isAndroid) openWa(r) })
  const doWa = () => phErr() || call('wa_login', { phone: digits }, r => { setWa({ ...r, kind: 'login' }); setMode('wait'); if (!isAndroid) openWa(r) })
  const doName = () => {
    const n = name.trim()
    if (n.length < 2) return 'Enter your name'
    setBusy(true)
    api('set_name', { name: n }).then(() => {
      try { localStorage.setItem('l3name', n) } catch {}
      setState('ok'); setTimeout(() => onLogin(loggedPh), 1000)
    }, x => say(x.message)).finally(() => setBusy(false))
  }
  const doNewPw = () => pwErr() || call('reset_set', { nonce: wa.nonce, password: pw }, done)

  // ask the server every 2 s (and right away when the player comes back from WhatsApp)
  const check = () => {
    if (!wa || checking.current) return
    checking.current = true
    api('wa_check', { nonce: wa.nonce }).then(r => {
      if (r.waiting) return
      clearInterval(poll.current)
      if (r.reset) { setPw(''); setPw2(''); setMode('newpw'); setTimeout(() => firstRef.current?.focus(), 300) } else done(r)
    }, x => { clearInterval(poll.current); say(x.message); go(wa.kind === 'reset' ? 'forgot' : wa.kind === 'login' ? 'walogin' : 'signup') }).finally(() => { checking.current = false })
  }
  useEffect(() => {
    if (mode !== 'wait' || !wa) return
    poll.current = setInterval(check, 2000)
    const vis = () => { if (!document.hidden) check() }
    document.addEventListener('visibilitychange', vis); window.addEventListener('focus', vis)
    return () => { clearInterval(poll.current); document.removeEventListener('visibilitychange', vis); window.removeEventListener('focus', vis) }
  }, [mode, wa])

  const title = state === 'ok' ? 'Vetrivel!' : { login: 'Login', walogin: 'Login', name: 'Your name', signup: 'Create account', forgot: 'Forgot password', wait: 'Send on WhatsApp', newpw: 'New password' }[mode]
  const phoneField = <label className="mg-field">{PH_ICON}<span className="mg-cc">+91</span>
    <input ref={mode === 'signup' || mode === 'name' ? undefined : firstRef} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} placeholder="Mobile number" value={ph} onChange={e => setPh(e.target.value.replace(/[^\d ]/g, ''))} aria-label="Mobile number" /></label>
  const pwField = (v, set, ph2, ac, ref) => <label className="mg-field">{KEY_ICON}
    <input ref={ref} type={show ? 'text' : 'password'} autoComplete={ac} maxLength={72} placeholder={ph2} value={v} onChange={e => set(e.target.value)} aria-label={ph2} />
    <button type="button" className="mg-eye" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button></label>

  // while typing (and on the longer forms) the big pictures fold away so the form sits at the top, above the keyboard
  const compact = typing || !['login', 'walogin', 'wait'].includes(mode)
  const onFocus = e => {
    if (e.target.tagName !== 'INPUT') return
    setTyping(true)
    const el = e.target
    setTimeout(() => { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }) } catch {} }, 320)
  }
  const onBlur = () => setTimeout(() => { if (!card.current?.contains(document.activeElement)) setTyping(false) }, 120)
  useEffect(() => { document.getElementById('mgl')?.scrollTo({ top: 0, behavior: 'smooth' }) }, [compact, mode])

  return (
    <div id="mgl" className={compact ? 'compact' : ''}>
      <div className="mg-sky" />
      <div className="mg-rays" />
      <div className="mg-streak l" /><div className="mg-streak r" />
      <div className="mg-spark">{SPARK.map((s, i) => <i key={i} style={s} />)}</div>

      <div className="mg-col">
        <img className="mg-mini" src={A + 'mg-name.webp'} alt="Murugan" />
        <div className="mg-hero">
          <div className="mg-halo" />
          <img src={A + 'mg-hero.webp'} alt="Lord Murugan" />
          <div className="mg-gleam" />
        </div>

        <div className="mg-cards">{CARDS.map((n, i) => <div key={n} className="mg-card" style={{ '--i': i }}><img src={A + 'mg-card-' + n + '.webp'} alt={n} /></div>)}</div>

        <div className="mg-badge">
          <div className="mg-bglow" />
          <img src={A + 'mg-badge.webp'} alt="Murugan" />
          {BALLS.map(([n, x, y, t], i) => <img key={i} className="mg-ball" src={A + 'ball' + n + '.webp'} alt="" style={{ left: x, top: y, '--t': t + 's', '--i': i }} />)}
        </div>

        <div ref={card} onFocus={onFocus} onBlur={onBlur} className={'mg-login' + (state === 'ok' ? ' win' : '')}>
          <div className="mg-title"><span className="lf">❧</span><b>{title}</b><span className="lf r">❧</span></div>
          {mode === 'login' ? (
            <form className="mg-form" onSubmit={e => run(doLogin, e)} noValidate>
              <div className="mg-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => mode !== 'login' && go('login')}>{KEY_ICON}Password</button>
                <button type="button" role="tab" aria-selected={mode === 'walogin'} className={mode === 'walogin' ? 'on' : ''} onClick={() => mode !== 'walogin' && go('walogin')}>{WA_ICON}WhatsApp</button>
              </div>
              {phoneField}
              {pwField(pw, setPw, 'Password', 'current-password')}
              <button type="button" className="mg-lnk mg-forgot" onClick={() => go('forgot')}>Forgot password?</button>
              <button className="mg-btn" disabled={busy}>{busy ? 'Logging in…' : <>Login <span>›</span></>}</button>
              {noPw && <button type="button" className="mg-bizbtn mg-setpw" onClick={() => { setNoPw(false); go('signup') }}>🔑 Set password for this number</button>}
              <p className="mg-alt">New player? <button type="button" className="mg-lnk" onClick={() => go('signup')}>Create account</button></p>
            </form>
          ) : mode === 'walogin' ? (
            <form className="mg-form" onSubmit={e => run(doWa, e)} noValidate>
              <div className="mg-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => mode !== 'login' && go('login')}>{KEY_ICON}Password</button>
                <button type="button" role="tab" aria-selected={mode === 'walogin'} className={mode === 'walogin' ? 'on' : ''} onClick={() => mode !== 'walogin' && go('walogin')}>{WA_ICON}WhatsApp</button>
              </div>
              {phoneField}
              <button className="mg-btn mg-wa" disabled={busy}>{busy ? 'Please wait…' : <>{WA_ICON}Login with WhatsApp</>}</button>
              <p className="mg-small">WhatsApp opens with a code. Just tap send from this number. No password needed.</p>
              <p className="mg-alt">New player? <button type="button" className="mg-lnk" onClick={() => go('signup')}>Create account</button></p>
            </form>
          ) : mode === 'name' ? (
            <form className="mg-form" onSubmit={e => run(doName, e)} noValidate>
              <p>Welcome to Murugan! 🙏 What should we call you?</p>
              <label className="mg-field">{USER_ICON}<input ref={firstRef} type="text" autoComplete="name" maxLength={40} placeholder="Your name" value={name} onChange={e => setName(e.target.value)} aria-label="Your name" /></label>
              <button className="mg-btn" disabled={busy}>{busy ? 'Saving…' : <>Continue <span>›</span></>}</button>
            </form>
          ) : mode === 'signup' ? (
            <form className="mg-form" onSubmit={e => run(doSignup, e)} noValidate>
              <label className="mg-field">{USER_ICON}<input ref={firstRef} type="text" autoComplete="name" maxLength={40} placeholder="Your name" value={name} onChange={e => setName(e.target.value)} aria-label="Your name" /></label>
              {phoneField}
              {pwField(pw, setPw, 'Create password (min 6)', 'new-password')}
              {pwField(pw2, setPw2, 'Confirm password', 'new-password')}
              <button className="mg-btn mg-wa" disabled={busy}>{busy ? 'Please wait…' : <>{WA_ICON}Verify on WhatsApp</>}</button>
              <p className="mg-small">Next you'll send a code on WhatsApp from this number. Your account is created only after you send it.</p>
              <p className="mg-alt">Already have an account? <button type="button" className="mg-lnk" onClick={() => go('login')}>Login</button></p>
            </form>
          ) : mode === 'forgot' ? (
            <form className="mg-form" onSubmit={e => run(doForgot, e)} noValidate>
              <p>Enter your registered mobile number. You'll send a code from its WhatsApp, then set a new password.</p>
              {phoneField}
              <button className="mg-btn mg-wa" disabled={busy}>{busy ? 'Please wait…' : <>{WA_ICON}Verify on WhatsApp</>}</button>
              <p className="mg-alt"><button type="button" className="mg-lnk" onClick={() => go('login')}>‹ Back to login</button></p>
            </form>
          ) : mode === 'wait' ? (
            <>
              <p>{isAndroid ? <>Open WhatsApp on <b>{fmt('91' + digits)}</b> and send this message:</> : <>WhatsApp opened with this message. Send it from <b>{fmt('91' + digits)}</b>.</>}</p>
              <div className="mg-chat">
                <div className="mg-chat-hd"><span className="mg-chat-av">M</span><div><b>Murugan</b><small>{wa && fmt(wa.number)}</small></div></div>
                <div className="mg-bubble">{wa?.text}<span>✓✓</span></div>
              </div>
              {isAndroid ? (<>
                <button className="mg-btn mg-wa" onClick={() => openPkg(wa, 'com.whatsapp')}>{WA_ICON}Open WhatsApp</button>
                <p className="mg-small mg-biz">Your number is on WhatsApp Business?</p>
                <button type="button" className="mg-bizbtn" onClick={() => openPkg(wa, 'com.whatsapp.w4b')}>{WA_ICON}Open WhatsApp Business</button>
              </>) : <button className="mg-btn mg-wa" onClick={() => openWa(wa)}>Open WhatsApp again <span>›</span></button>}
              <p className="mg-wait"><i className="mg-spin" />{state === 'ok' ? 'Verified!' : 'Waiting for your WhatsApp message…'}</p>
              <p className="mg-small">WhatsApp didn't open? Send <b>{wa?.text}</b> to <b>{wa && fmt(wa.number)}</b> · <button type="button" className="mg-lnk" onClick={() => go(wa?.kind === 'reset' ? 'forgot' : wa?.kind === 'login' ? 'walogin' : 'signup')}>Start again</button></p>
            </>
          ) : (
            <form className="mg-form" onSubmit={e => run(doNewPw, e)} noValidate>
              <p>Number verified ✅ Set a new password for <b>{fmt('91' + digits)}</b>.</p>
              {pwField(pw, setPw, 'New password (min 6)', 'new-password', firstRef)}
              {pwField(pw2, setPw2, 'Confirm password', 'new-password')}
              <button className="mg-btn" disabled={busy}>{busy ? 'Saving…' : <>Save &amp; login <span>›</span></>}</button>
            </form>
          )}
          <div className="mg-foot"><i /><span>♛</span><i /></div>
          <small className="mg-age">By continuing, you confirm you are 18+ or older.</small>
        </div>
      </div>
      <div className={'toast' + (msg ? ' on' : '')}>{msg}</div>
    </div>
  )
}
