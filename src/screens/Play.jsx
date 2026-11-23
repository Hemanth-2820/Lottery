import React from 'react'
import Ball from '../components/Ball.jsx'
import { FlipClock } from '../components/Clocks.jsx'
import { CLOSE, LOTS, PRICE, STAKE, WIN, closeLbl, current, hms, hrs, inr, lbl, past, perms, sh12, skyElev, skyMode, stakePrice, stakeWin } from '../lib/lottery.js'

const NOTE = 'Tickets will not be available to purchase 3 minutes before the draw  ★  '
const LEFT = [22, 50.2, 78.8]   // where the three domes sit on the stage picture (%)

export default function Play({ show, mode, tubes, shown, target, qty, cart, bump, glassRefs, btRef,
  stake = 0, onStake, onMode, onBall, onType, onTube, onQty, onAdd, onDel, onPay, onTicket }) {
  const shut = show.left <= CLOSE, k = show.d.h
  const L = LOTS.find(x => x.k === show.d.lot), last = L.h.filter(x => x <= hrs()).pop()
  const { pos, v, n, ok } = current(tubes, mode), full = mode === 1 && n >= 2
  const pm = mode === 2 && n === 3 ? perms(v) : []
  const p1 = stakePrice(1, stake), p2 = stakePrice(2, stake), p3 = stakePrice(3, stake)
  const w1 = stakeWin(WIN[0], stake), w2 = stakeWin(WIN[1], stake), w3 = stakeWin(WIN[2], stake)
  const cost = (mode === 0 ? p1 * n : stakePrice(mode + 1, stake)) * qty
  const count = cart.reduce((a, x) => a + x.q, 0), total = cart.reduce((a, x) => a + x.q * (x.price ?? PRICE[x.pos.length - 1]), 0)
  // spark position on the fuse: 0-86% is time until booking closes (3 h scale), the last 14% is the closed zone
  const fuse = (shut ? .86 + .14 * (1 - show.left / CLOSE) : .86 * (1 - Math.min(1, (show.left - CLOSE) / 10800))) * 100

  return (
    <section className={'st' + (shut ? ' lock' : '')} id="s-play">
      <div className="pnote"><div>{NOTE.repeat(4)}</div></div>

      <div className={'pinfo' + (show.left <= 600 ? ' soon' : '') + (shut ? ' shut' : '')} id="pinfo">
        <canvas className="sky" id="psky" data-m={skyMode(k)} data-v={k * 1.3} data-e={skyElev(k)} />
        <div className="prow">
          <div className="pl">
            <small>NOW BOOKING</small><b id="plot">{show.d.lot} Lottery</b>
            <span>{last ? <>Last {sh12(last)} {[...past(last, show.d.lot)].map((x, j) => <Ball key={j} n={x} size={22} />)}</> : 'No result yet today'}</span>
          </div>
          <div className="pr"><small>{shut ? 'Booking closed' : 'Time remaining'}</small><FlipClock text={hms(shut ? 0 : show.left)} /></div>
        </div>
        <div className="fz" style={{ '--p': fuse.toFixed(2) + '%' }}><i className="burn" /><i className="red" /><i className="spark" /></div>
        <div className="fl"><span>Booking closes {closeLbl(k)}</span><span>Draw {lbl(k)}</span></div>
      </div>
      <div className="pclosed">Booking closed for this draw. Tickets stop 3 minutes before the draw.</div>

      <div className="stk">
        <div className="stk-hd"><b>Ticket price</b><small>Higher price, bigger prize</small></div>
        <div className="stk-seg">{STAKE.map((_, i) => (
          <button key={i} className={i === stake ? 'on' : ''} onClick={() => onStake(i)}>
            <b>{inr(stakePrice(1, i))}</b><small>{['Normal', '2× prize', '5× prize'][i]}</small>
          </button>))}</div>
      </div>

      <div className="lamps" id="lamps">
        {[['Single ' + inr(p1), 'A, B or C · win ' + inr(w1)], ['Double ' + inr(p2), 'AB, AC, BC · win ' + inr(w2)], ['Triple ' + inr(p3), 'ABC · win ' + inr(w3)]].map(([t, s], i) =>
          <button key={i} className={i === mode ? 'on' : ''} onClick={() => onMode(i)}><b>{t}</b>{s}</button>)}
      </div>

      <div className="tubes" id="tubes">
        {['A', 'B', 'C'].map((l, i) => (
          <div key={l} className={'tube' + (!full && i === target && tubes[i] === null ? ' tg' : '')} style={{ left: LEFT[i] + '%', opacity: full && tubes[i] === null ? .35 : 1 }} onClick={() => onTube(i)}>
            <button className="glass" aria-label={'Dome ' + l} ref={el => (glassRefs.current[i] = el)}>
              {shown[i] !== null && <Ball n={shown[i]} size={66} cls="land" />}
            </button>
          </div>
        ))}
      </div>

      <div className="say">
        {mode === 0 ? (n ? <><b>{[...pos].map((p, j) => p + '=' + v[j]).join('  ')}</b> · {n} Single bet{n > 1 ? 's' : ''} · win <em>{inr(w1)}</em> each</> : 'Single: every tube is its own ' + inr(p1) + ' bet. Tap a ball.')
          : mode === 1 ? (ok ? <><b>{pos} = {v}</b> · Double · win <em>{inr(w2)}</em></> : 'Double: fill any two tubes (AB, AC or BC).')
            : (ok ? <><b>ABC = {v}</b> · Triple · win <em>{inr(w3)}</em><small>BOX adds {pm.join(' ')}</small></> : 'Triple: fill all three tubes. BOX adds every order.')}
      </div>

      {/* type the number directly: one digit per box */}
      <div className="tin">
        <div className="tin-hd"><b>Type your number</b><small>{mode === 0 ? 'Fill any box' : mode === 1 ? 'Fill any 2 boxes' : 'Fill all 3 boxes'}</small></div>
        <div className="tin-row">{['A', 'B', 'C'].map((l, i) => {
          const off = mode === 1 && n >= 2 && tubes[i] === null
          return <label key={l} className={'tin-box b' + i + (tubes[i] !== null ? ' on' : '') + (off ? ' off' : '')}>
            <em>{l}</em>
            <input inputMode="numeric" pattern="[0-9]*" maxLength={1} placeholder="–" disabled={off || shut} value={tubes[i] ?? ''} aria-label={'Digit for ' + l}
              onFocus={e => e.target.select()}
              onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(-1); onType(i, v === '' ? null : +v)
                if (v !== '') { const all = [...e.target.closest('.tin').querySelectorAll('input:not(:disabled)')]; const j = all.indexOf(e.target); if (all[j + 1]) all[j + 1].focus(); else e.target.blur() } }} />
          </label>
        })}</div>
        <div className="tin-or"><i /><span>or tap a ball</span><i /></div>
      </div>

      <div className="tray gl">
        {[...Array(10)].map((_, d) => <button key={d} className={tubes.includes(d) ? 'sel' : ''} aria-label={'Ball ' + d} onClick={e => onBall(d, e.currentTarget)}><Ball n={d} size={46} /></button>)}
      </div>

      {/* the player's numbers: wrapped grid (no sideways scrolling), grouped by type, each removable */}
      {cart.length ? (
        <div className="tk">
          <div className="tk-hd"><b>Your numbers</b><span>{cart.length} bet{cart.length > 1 ? 's' : ''} · {inr(total)}</span></div>
          {[3, 2, 1].map(n => {
            const rows = cart.map((x, i) => [x, i]).filter(([x]) => x.pos.length === n)
            if (!rows.length) return null
            return (
              <div key={n} className="tk-grp">
                <small className="tk-type">{['', 'Single', 'Double', 'Triple'][n]} · {inr(rows[0][0].price ?? stakePrice(n, rows[0][0].s || 0))} each · win {inr(stakeWin(WIN[n - 1], rows[0][0].s || 0))}</small>
                <div className="tk-grid">{rows.map(([x, i]) => (
                  <div key={x.pos + x.v + (x.s || 0)} className="tk-chip">
                    <span className="tk-balls">{[...x.pos].map((p, j) => <i key={j}><em>{p}</em><Ball n={+x.v[j]} size={24} /></i>)}</span>
                    <span className="tk-q">{inr(x.price ?? stakePrice(x.pos.length, x.s || 0))} ×{x.q}</span>
                    <button aria-label={`Remove ${x.pos} ${x.v}`} onClick={() => onDel(i)}>✕</button>
                  </div>
                ))}</div>
              </div>
            )
          })}
        </div>
      ) : <div className="perm"><small>Your numbers will show here. You can remove any of them.</small></div>}

      <div className="act">
        <div className="qty gl"><button aria-label="Less" onClick={() => onQty(-1)}>−</button><b>{qty}</b><button aria-label="More" onClick={() => onQty(1)}>+</button></div>
        <button className="add" disabled={!ok} onClick={() => onAdd(false)}>{ok ? 'ADD ' + inr(cost) : 'ADD'}</button>
        {mode === 2 && <button className="add box" disabled={!ok} onClick={() => onAdd(true)}>{ok ? `BOX ${pm.length} · ${inr(p3 * pm.length * qty)}` : 'BOX'}</button>}
      </div>

      <div key={bump} className={'bar gl' + (bump ? ' bump' : '')}>
        <button style={{ textAlign: 'left' }} onClick={onTicket}><small>{count ? count + ' number' + (count > 1 ? 's' : '') + ' in ticket' : 'Ticket is empty'}</small><b ref={btRef}>{inr(total)}</b></button>
        <button className="pay" onClick={onPay}>Pay now</button>
      </div>
    </section>
  )
}
