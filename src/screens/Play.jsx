import React, { useState } from 'react'
import Ball from '../components/Ball.jsx'
import { FlipClock } from '../components/Clocks.jsx'
import { CLOSE, LOTS, PRICE, STAKE, WIN, closeLbl, current, hms, hrs, inr, lbl, past, perms, sh12, skyElev, skyMode, stakePrice, stakeWin } from '../lib/lottery.js'

const NOTE = 'Tickets will not be available to purchase 3 minutes before the draw  ★  '
const LEFT = [22, 50.2, 78.8]   // where the three domes sit on the stage picture (%)

export default function Play({ show, mode, tubes, shown, target, qty, cart, bump, glassRefs, btRef,
  stake = 0, onStake, onMode, onBall, onType, onTube, onQty, onAdd, onAddRow, onDel, onPay, onTicket }) {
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

  const [dg, setDg] = useState({})
  const digs = r => dg[r] || Array(r.length).fill('')
  const setDig = (r, j, v) => setDg(o => { const a = [...(o[r] || Array(r.length).fill(''))]; a[j] = v; return { ...o, [r]: a } })
  const guess = rows => setDg(o => { const n = { ...o }; rows.forEach(r => { n[r] = [...r].map(() => String(Math.floor(Math.random() * 10))) }); return n })
  const addRow = (r, box, e) => { const d = digs(r); if (d.some(x => x === '')) return; onAddRow(r, d.join(''), box, e.currentTarget); setDg(o => ({ ...o, [r]: Array(r.length).fill('') })) }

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

      {/* vertical bet cards: Single / Double / Triple, each row typed directly */}
      {[['Single', p1, w1, ['A', 'B', 'C']], ['Double', p2, w2, ['AB', 'AC', 'BC']], ['Triple', p3, w3, ['ABC']]].map(([t, pr, w, rows], ci) => (
        <div key={t} className={'vc vc' + ci}>
          <div className="vc-hd">
            <span className="vc-n">{ci + 1}</span>
            <div className="vc-t"><b>{t}</b><small>{inr(pr)} per number</small></div>
            <span className="vc-w"><small>WIN</small>{inr(w)}</span>
            <button className="vc-g" disabled={shut} onClick={() => guess(rows)} aria-label={'Guess ' + t}>🎲</button>
          </div>
          {rows.map(r => {
            const d = digs(r), done = d.every(x => x !== '')
            const pm = r.length === 3 && done ? perms(d.join('')) : []
            return (
              <div key={r} className={'vr' + (r.length === 3 ? ' tri' : '')}>
                <div className="vr-in">
                  <span className="vr-tags">{[...r].map(l => <i key={l} className={'vt t' + 'ABC'.indexOf(l)}>{l}</i>)}</span>
                  <span className="vr-boxes">{d.map((x, j) => (
                    <input key={j} className={'vb' + (x !== '' ? ' on' : '')} inputMode="numeric" pattern="[0-9]*" maxLength={1} placeholder="–" value={x} disabled={shut}
                      aria-label={r[j] + ' digit'} onFocus={e => e.target.select()}
                      onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(-1); setDig(r, j, v)
                        if (v !== '') { const nx = e.target.parentNode.children[j + 1]; nx ? nx.focus() : e.target.blur() } }} />
                  ))}</span>
                </div>
                <div className="vr-act">
                  {r.length === 3 && <button className="va bx" disabled={!done || shut} onClick={e => addRow(r, true, e)}>BOX{pm.length ? ` ${pm.length} · ${inr(p3 * pm.length * qty)}` : ''}</button>}
                  <button className="va" disabled={!done || shut} onClick={e => addRow(r, false, e)}>{done && r.length === 3 ? 'ADD ' + inr(p3 * qty) : 'ADD'}</button>
                </div>
              </div>
            )
          })}
        </div>
      ))}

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

      <div className="act"><span className="act-l">Quantity for each ADD</span>
        <div className="qty gl"><button aria-label="Less" onClick={() => onQty(-1)}>−</button><b>{qty}</b><button aria-label="More" onClick={() => onQty(1)}>+</button></div>
      </div>

      <div key={bump} className={'bar gl' + (bump ? ' bump' : '')}>
        <button style={{ textAlign: 'left' }} onClick={onTicket}><small>{count ? count + ' number' + (count > 1 ? 's' : '') + ' in ticket' : 'Ticket is empty'}</small><b ref={btRef}>{inr(total)}</b></button>
        <button className="pay" onClick={onPay}>Pay now</button>
      </div>
    </section>
  )
}
