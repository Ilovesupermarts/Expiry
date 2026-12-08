import { RotateCcw, Sparkles } from 'lucide-react'
import { formatReadableDate, getStampInfo } from '../utils/dates'

export default function SavedView({ items, onRestoreItem }) {
  const active = items.filter((i) => i.status === 'active')
  const eaten = items.filter((i) => i.status === 'consumed')
  const discarded = items.filter((i) => i.status === 'discarded')

  const totalFinished = eaten.length + discarded.length
  const saveRate = totalFinished > 0 ? Math.round((eaten.length / totalFinished) * 100) : 100

  const eatFirstIdeas = active
    .filter((i) => {
      const s = getStampInfo(i.expiryDate)
      return s.days <= 7 && i.useTip
    })
    .sort((a, b) => getStampInfo(a.expiryDate).days - getStampInfo(b.expiryDate).days)

  const history = [...eaten, ...discarded].sort(
    (a, b) => new Date(b.finishedAt || b.createdAt).getTime() - new Date(a.finishedAt || a.createdAt).getTime(),
  )

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h2 className="section-heading">Kitchen Journal</h2>
        <p className="section-sub">Track food you rescued before expiry and quick ideas for what to cook next.</p>
      </div>

      <div className="stat-strip">
        <div className="stat-card mint">
          <div className="stat-value">{eaten.length}</div>
          <div className="stat-label">Eaten</div>
        </div>
        <div className="stat-card coral">
          <div className="stat-value">{discarded.length}</div>
          <div className="stat-label">Tossed</div>
        </div>
        <div className="stat-card yellow">
          <div className="stat-value">{saveRate}%</div>
          <div className="stat-label">Saved</div>
        </div>
      </div>

      {eatFirstIdeas.length > 0 && (
        <div className="form-section-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <Sparkles size={17} color="#d68b00" />
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
              Eat-First Ideas
            </strong>
          </div>
          {eatFirstIdeas.map((item) => {
            const stamp = getStampInfo(item.expiryDate)
            return (
              <div
                key={item.id}
                style={{
                  paddingTop: '9px',
                  borderTop: '1px solid #f0e8d9',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <strong style={{ fontSize: '0.92rem' }}>{item.name}</strong>
                  <span className={`expiry-stamp tier-${stamp.tier}`} style={{ fontSize: '0.66rem', padding: '2px 7px' }}>
                    {stamp.label}
                  </span>
                </div>
                <p style={{ fontSize: '0.84rem', color: 'var(--ink-soft)', fontStyle: 'italic' }}>
                  {item.useTip}
                </p>
              </div>
            )
          })}
        </div>
      )}

      <div className="form-section-card">
        <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
          Finished &amp; History
        </strong>
        {history.length === 0 ? (
          <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)' }}>
            Tap <strong>Eaten</strong> on any card when you finish a product — it will appear here so you can celebrate zero waste!
          </p>
        ) : (
          history.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                paddingTop: '10px',
                borderTop: '1px solid #f0e8d9',
              }}
            >
              <div>
                <strong style={{ fontSize: '0.9rem' }}>{item.name}</strong>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                  {item.status === 'consumed' ? 'Eaten' : 'Tossed'} · Exp {formatReadableDate(item.expiryDate)}
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 10px', fontSize: '0.76rem' }}
                onClick={() => onRestoreItem(item)}
              >
                <RotateCcw size={13} />
                <span>Restore</span>
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  )
}
