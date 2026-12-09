import React, { useEffect, useRef, useState } from 'react'
import { LIVE, api, setToken } from '../lib/api.js'
import './login.css'

// Murugan sign-in, built from separate pieces so every part can move:
// glowing stage background with light rays and sparkles, Lord Murugan header floating,
// the 5 lottery cards popping in, the "Murugan Lucky Draw" badge with floating balls,
// and a real glass login card (email -> 6-digit code shown as lottery balls).
const A = import.meta.env.BASE_URL + 'art/'
const CARDS = ['dear', 'kerala', 'goa', 'sikkim', 'punjab']
const BALLS = [[3, '6%', '8%', 2.4], [7, '84%', '4%', 2.9], [2, '0%', '58%', 3.2], [5, '88%', '56%', 2.6]]   // [number, left, top, seconds]
const SPARK = [...Array(26)].map((_, i) => ({ '--x': (i * 37 + 7) % 100 + '%', '--t': 5 + (i * 13) % 6 + 's', '--dl': -((i * 29) % 90) / 10 + 's', '--s': 2 + (i * 7) % 3 + 'px' }))
const mask = e => { const [n, d] = e.split('@'); return n[0] + '***@' + d }
const maskPh = p => '+91 ' + p.slice(0, 2) + '******' + p.slice(-2)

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

export default function Login({ onLogin }) {
  // step 0 = "Login with WhatsApp", 1 = waiting for the player's WhatsApp message,
  // 2 = "played before with email?", 3 = old email, 4 = email code
  const [step, setStep] = useState(0), [ph, setPh] = useState('')
  const [wa, setWa] = useState(null)               // {code, nonce, number, text}
  const [email, setEmail] = useState('')
  const [code, setCode] = useState(''), [otp, setOtp] = useState(''), [state, setState] = useState('')
  const [left, setLeft] = useState(0), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const otpRef = useRef(), tm = useRef(), poll = useRef(), checking = useRef(false)
  const say = m => { setMsg(m); clearTimeout(tm.current); tm.current = setTimeout(() => setMsg(''), 2800) }
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(l => l - 1), 1000); return () => clearTimeout(t) }, [left])
  const linking = step >= 3
  const waLink = w => 'https://wa.me/' + w.number + '?text=' + encodeURIComponent(w.text)
  const openWa = w => { try { window.location.href = waLink(w) } catch { window.open(waLink(w), '_blank') } }

  const done = p => { setState('ok'); otpRef.current?.blur(); setTimeout(() => onLogin(p || ph), 2600) }
  const start = () => {
    if (busy) return
    setBusy(true)
    api('wa_start', {}).then(r => { setWa(r); setStep(1); setState(''); openWa(r) }, x => say(x.message)).finally(() => setBusy(false))
  }
  // ask the server every 2 s (and right away when the player comes back from WhatsApp)
  const check = () => {
    if (!wa || checking.current) return
    checking.current = true
    api('wa_check', { nonce: wa.nonce }).then(r => {
      if (r.waiting) return
      clearInterval(poll.current); setToken(r.token); setPh(r.phone)
      r.new ? setStep(2) : done(r.phone)
    }, x => { clearInterval(poll.current); say(x.message); setStep(0); setWa(null) }).finally(() => { checking.current = false })
  }
  useEffect(() => {
    if (step !== 1 || !wa) return
    poll.current = setInterval(check, 2000)
    const vis = () => { if (!document.hidden) check() }
    document.addEventListener('visibilitychange', vis); window.addEventListener('focus', vis)
    return () => { clearInterval(poll.current); document.removeEventListener('visibilitychange', vis); window.removeEventListener('focus', vis) }
  }, [step, wa])

  const codeStep = (s, c, text) => { setCode(c); setOtp(''); setState(''); setLeft(30); setStep(s); say(text); setTimeout(() => otpRef.current?.focus(), 400) }
  const sendLink = e => {
    if (e) e.preventDefault()
    const em = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return say('Enter the email you used before')
    setBusy(true)
    api('link_send', { email: em }).then(r => codeStep(4, r.dev_code || '', 'Code sent to ' + mask(em)), x => say(x.message)).finally(() => setBusy(false))
  }
  const type = v => {
    if (state === 'ok') return
    v = v.replace(/\D/g, '').slice(0, 6); setOtp(v); setState('')
    if (v.length < 6) return
    const bad = m => { setState('bad'); say(m || 'Wrong code. Try again.'); setTimeout(() => { setOtp(''); setState('') }, 700) }
    api('link_verify', { email: email.trim(), code: v }).then(r => { setToken(r.token); done() }, x => bad(x.message))
  }
  const title = state === 'ok' ? 'Vetrivel!' : ['Login', 'Send on WhatsApp', 'Welcome!', 'Old account', 'Enter code'][step]

  return (
    <div id="mgl">
      <div className="mg-sky" />
      <div className="mg-rays" />
      <div className="mg-streak l" /><div className="mg-streak r" />
      <div className="mg-spark">{SPARK.map((s, i) => <i key={i} style={s} />)}</div>

      <div className="mg-col">
        <div className="mg-hero">
          <div className="mg-halo" />
          <img src={A + 'mg-hero.webp'} alt="Lord Murugan" />
          <div className="mg-gleam" />
        </div>

        <div className="mg-cards">{CARDS.map((n, i) => <div key={n} className="mg-card" style={{ '--i': i }}><img src={A + 'mg-card-' + n + '.webp'} alt={n} /></div>)}</div>

        <div className="mg-badge">
          <div className="mg-bglow" />
          <img src={A + 'mg-badge.webp'} alt="Murugan Lucky Draw" />
          {BALLS.map(([n, x, y, t], i) => <img key={i} className="mg-ball" src={A + 'ball' + n + '.webp'} alt="" style={{ left: x, top: y, '--t': t + 's', '--i': i }} />)}
        </div>

        <div className={'mg-login' + (state === 'ok' ? ' win' : '')}>
          <div className="mg-title"><span className="lf">❧</span><b>{title}</b><span className="lf r">❧</span></div>
          {step === 0 ? (
            <>
              <p>Log in with your <b>WhatsApp</b>. No password, no code to type.</p>
              <ol className="mg-steps">
                <li><i>1</i>Tap the button below</li>
                <li><i>2</i>WhatsApp opens. Just tap <b>Send</b></li>
                <li><i>3</i>Come back here. You're in!</li>
              </ol>
              <button className="mg-btn mg-wa" disabled={busy} onClick={start}>{busy ? 'Opening…' : <><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.4 0 .5l-.4.6-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.2.5.1.6 0l.9-1c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3.1.2.1.7-.1 1.4Z" /></svg>Login with WhatsApp</>}</button>
            </>
          ) : step === 1 ? (
            <>
              <p>Send this message to <b>Murugan</b> on WhatsApp:</p>
              <div className="mg-wamsg"><span>MURUGAN LOGIN</span><div className="mg-otp ok">{(wa?.code || '').split('').map((d, i) => <span key={i}><img src={A + 'ball' + d + '.webp'} alt={d} /></span>)}</div></div>
              <p className="mg-wait"><i className="mg-spin" />{state === 'ok' ? 'Logged in!' : 'Waiting for your WhatsApp message…'}</p>
              <button className="mg-btn mg-wa" onClick={() => openWa(wa)}>Open WhatsApp again <span>›</span></button>
              <p className="mg-small">WhatsApp didn't open? Send <b>{wa?.text}</b> to <b>+{wa?.number.slice(0, 2)} {wa?.number.slice(2, 7)} {wa?.number.slice(7)}</b> · <button type="button" className="mg-lnk" onClick={() => { setStep(0); setWa(null) }}>Start again</button></p>
            </>
          ) : step === 2 ? (
            <>
              <p>Your account is ready. Did you play <b>Murugan</b> before with an <b>email</b>?</p>
              <button className="mg-btn" onClick={done}>No, I'm new <span>›</span></button>
              <p className="mg-small"><button type="button" className="mg-lnk" onClick={() => setStep(3)}>Yes, bring my old wallet and tickets</button></p>
            </>
          ) : step === 3 ? (
            <form onSubmit={sendLink} noValidate>
              <p>Enter the email you used before. We'll send a code there once, then your old wallet and tickets move to this mobile number.</p>
              <label className="mg-field">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3.5 6.5 12 13l8.5-6.5" /></svg>
                <input type="email" inputMode="email" autoComplete="email" placeholder="Your old email address" value={email} onChange={e => setEmail(e.target.value)} aria-label="Email" />
              </label>
              <button className="mg-btn" disabled={busy}>{busy ? 'Sending…' : <>Send code <span>›</span></>}</button>
              <p className="mg-small"><button type="button" className="mg-lnk" onClick={done}>Skip, I'm new</button></p>
            </form>
          ) : (
            <>
              <p>{linking ? <>Sent to <b>{mask(email.trim())}</b></> : <>Sent on WhatsApp to <b>{maskPh(ph)}</b></>} · <button type="button" className="mg-lnk" onClick={() => setStep(linking ? 3 : 0)}>Change</button></p>
              <label className={'mg-otp ' + state}>
                {[0, 1, 2, 3, 4, 5].map(i => <span key={i} className={i === otp.length && state !== 'ok' ? 'cur' : ''}>{otp[i] !== undefined && <img key={otp[i] + i} src={A + 'ball' + otp[i] + '.webp'} alt={otp[i]} />}</span>)}
                {state === 'ok' && <Burst />}
                <input ref={otpRef} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e => type(e.target.value)} aria-label="6-digit code" />
              </label>
              <p className="mg-small">{linking ? 'Check your email inbox (and Spam).' : 'Open WhatsApp, tap Copy code, and paste it here.'} {left > 0 ? 'Send again in 0:' + String(left).padStart(2, '0') : <button type="button" className="mg-lnk" onClick={() => sendLink()}>Send the code again</button>}</p>
            </>
          )}
          <div className="mg-foot"><i /><span>♛</span><i /></div>
          <small className="mg-age">By continuing, you confirm you are 18+ or older.</small>
        </div>
      </div>
      <div className={'toast' + (msg ? ' on' : '')}>{msg}</div>
    </div>
  )
}
