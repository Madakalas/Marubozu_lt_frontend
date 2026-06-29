import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Box, Typography, Select, MenuItem, FormControl, InputLabel,
  CircularProgress, Tooltip,
} from '@mui/material';
import { API, apiFetch } from '../api';
import { useAppCtx } from '../context/AppContext';

const MONTHS     = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTH_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONO  = "'JetBrains Mono','Fira Code',monospace";
const INTER = "'Inter',-apple-system,BlinkMacSystemFont,sans-serif";

const TF_ORDER = ['1min','5min','15min','30min','1hour','2hour','4hour','8hour','12hour','1day','2days','1week','2weeks','1month'];

const TF_LABELS_FB = {
  '1min':'1 Min','5min':'5 Min','15min':'15 Min','30min':'30 Min','1hour':'1 Hour',
  '2hour':'2 Hour','4hour':'4 Hour','8hour':'8 Hour','12hour':'12 Hour',
  '1day':'1 Day','2days':'2 Days','1week':'1 Week','2weeks':'2 Weeks','1month':'1 Month',
};

// Very short labels for compact in-cell display
const TF_SHORT = {
  '1min':'1m','5min':'5m','15min':'15m','30min':'30m',
  '1hour':'1H','2hour':'2H','4hour':'4H','8hour':'8H','12hour':'12H',
  '1day':'1D','2days':'2D','1week':'1W','2weeks':'2W','1month':'1M',
};

const HORIZONS = [
  { key:'6_candles',  label:'6C'  },
  { key:'12_candles', label:'12C' },
  { key:'18_candles', label:'18C' },
  { key:'24_candles', label:'24C' },
  { key:'48_candles', label:'48C' },
  { key:'60_candles', label:'60C' },
  { key:'72_candles', label:'72C' },
];

const PRICE_PREFERRED = ['1day','8hour','12hour','4hour','2hour','1hour','1week','30min','15min','5min','1min','2days','2weeks','1month'];

// ── Day-of-week helpers ──
const DOW_LABELS  = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const jsDayToIdx  = { 1:0, 2:1, 3:2, 4:3, 5:4, 6:5, 0:6 };
function getDayIdx(ts) { if (!ts) return -1; return jsDayToIdx[new Date(ts).getUTCDay()]; }

// ── Signal helpers ──
function getHorizonReturn(row, hKey) {
  const hd = row.candle_data?.future_performance_data?.horizons?.[hKey];
  if (!hd?.available) return null;
  const n = parseFloat(hd.price_movement?.final_return_percent);
  return isNaN(n) ? null : n;
}

function calcF1F5(row) {
  const data = row.candle_data || {};
  const sig  = row.signal;
  let f1=0, f2=0, f3=0, f4=0, f5=0;
  const rsi = data.rsi;
  if (rsi != null) {
    if (sig==='buy')  { if(rsi<20)f1=30; else if(rsi<25)f1=20; else if(rsi<30)f1=5; }
    else              { if(rsi>82)f1=30; else if(rsi>=78)f1=20; else if(rsi>=72)f1=5; else if(rsi>=65)f1=-10; }
  }
  const adx = data.adx_data?.adx;
  if (adx!=null) { if(adx>=55)f2=30; else if(adx>=40)f2=20; else if(adx>=30)f2=10; }
  const pc = Math.abs(data.divergence_data?.price_change_percent ?? 0);
  if(pc>10)f3=30; else if(pc>=5)f3=20; else if(pc>=2)f3=10; else if(pc<1&&pc>=0.5)f3=-15;
  const sk = data.srsi_k;
  if (sk!=null) {
    if(sig==='buy')  { if(sk<5)f4=20; else if(sk<=10)f4=10; }
    else             { if(sk>95)f4=20; else if(sk>=90)f4=10; }
  }
  const bbp = data.bb_data?.bbp;
  if (bbp!=null) {
    if(sig==='buy')  { if(bbp<-0.15)f5=20; else if(bbp<=-0.05)f5=10; }
    else             { if(bbp>1.15)f5=20; else if(bbp>=1.05)f5=10; }
  }
  return f1+f2+f3+f4+f5;
}

function calcDayBonus(row, dayWrMap) {
  const idx = getDayIdx(row.candle_close_ts);
  if (idx < 0) return 0;
  const wr = dayWrMap[`${DOW_LABELS[idx]}|${row.signal}`] ?? null;
  if (wr === null) return 0;
  if (wr >= 75) return 20;
  if (wr >= 60) return 10;
  if (wr >= 50) return 0;
  if (wr >= 40) return -10;
  return -20;
}

function calcDynScore(row, dayWrMap = {}) {
  return (row.confidence || 100) + calcF1F5(row) + calcDayBonus(row, dayWrMap);
}

// ── Monthly price return ──
function calcMonthlyReturn(candles) {
  if (!candles.length) return null;
  const open  = parseFloat(candles[0].data?.open);
  const close = parseFloat(candles[candles.length - 1].data?.close);
  if (!Number.isFinite(open) || !Number.isFinite(close) || open === 0) return null;
  return ((close - open) / open) * 100;
}

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

function avgArr(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
}

function pct(n) {
  if (n == null) return '—';
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

// ── Rich tooltip content ──
function CellTooltip({ ret, month, year, candleCount, signals, selectedTfs }) {
  // Per-TF breakdown
  const tfGroups = {};
  signals.forEach(s => {
    const tf = s._tf || 'unknown';
    if (!tfGroups[tf]) tfGroups[tf] = { buys: [], sells: [] };
    if (s.signal === 'buy') tfGroups[tf].buys.push(s);
    else tfGroups[tf].sells.push(s);
  });
  const activeTfs = TF_ORDER.filter(tf => tfGroups[tf]);

  // Horizon avg returns across all signals
  const horizonData = HORIZONS.map(h => {
    const rets = signals.map(s => getHorizonReturn(s, h.key)).filter(v => v != null);
    return { label: h.label, avg: avgArr(rets), count: rets.length };
  });

  // Avg dynamic score (signals are pre-enriched with .dynScore including day bonus)
  const scores = signals.map(s => s.dynScore ?? calcDynScore(s));
  const avgScore = avgArr(scores);

  const hasSigs = signals.length > 0;
  const hasHorizonData = horizonData.some(h => h.avg != null);

  return (
    <Box sx={{ p: 0.75, minWidth: 240, maxWidth: 320 }}>
      {/* Header */}
      <Typography sx={{ fontSize: 12, fontWeight: 700, mb: 0.5, fontFamily: INTER }}>
        {MONTH_FULL[month]} {year}
      </Typography>

      {/* Monthly return */}
      <Box sx={{ display: 'flex', gap: 1, mb: hasSigs ? 1 : 0 }}>
        <Typography sx={{ fontSize: 11, color: '#c4cdd9', fontFamily: INTER }}>
          Monthly return:
        </Typography>
        <Typography sx={{
          fontSize: 11, fontWeight: 700, fontFamily: MONO,
          color: ret == null ? '#94a3b8' : ret >= 0 ? '#86efac' : '#fca5a5',
        }}>
          {ret == null ? '—' : pct(ret)}
        </Typography>
        <Typography sx={{ fontSize: 10, color: '#64748b', fontFamily: INTER, ml: 'auto' }}>
          {candleCount} candles
        </Typography>
      </Box>

      {hasSigs && (
        <>
          {/* Divider */}
          <Box sx={{ height: '1px', bgcolor: 'rgba(255,255,255,0.1)', mb: 0.75 }} />

          {/* Per-TF signal breakdown */}
          <Typography sx={{ fontSize: 9, fontWeight: 700, color: '#94a3b8', fontFamily: INTER, textTransform: 'uppercase', letterSpacing: '0.06em', mb: 0.4 }}>
            Signals by Timeframe
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '2px', mb: 0.75 }}>
            {activeTfs.map(tf => {
              const g = tfGroups[tf];
              return (
                <Box key={tf} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <Typography sx={{ fontSize: 10, fontWeight: 700, fontFamily: MONO, color: '#e2e8f0', minWidth: 28 }}>
                    {TF_SHORT[tf] || tf}
                  </Typography>
                  {g.buys.length > 0 && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                      <Typography sx={{ fontSize: 9, color: '#86efac', fontFamily: MONO }}>▲</Typography>
                      <Typography sx={{ fontSize: 10, fontWeight: 700, color: '#86efac', fontFamily: MONO }}>{g.buys.length}</Typography>
                    </Box>
                  )}
                  {g.sells.length > 0 && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '2px', ml: g.buys.length > 0 ? 0.5 : 0 }}>
                      <Typography sx={{ fontSize: 9, color: '#fca5a5', fontFamily: MONO }}>▼</Typography>
                      <Typography sx={{ fontSize: 10, fontWeight: 700, color: '#fca5a5', fontFamily: MONO }}>{g.sells.length}</Typography>
                    </Box>
                  )}
                  <Typography sx={{ fontSize: 9, color: '#64748b', fontFamily: MONO, ml: 'auto' }}>
                    {g.buys.length + g.sells.length} total
                  </Typography>
                </Box>
              );
            })}
          </Box>

          {/* Horizon performance */}
          {hasHorizonData && (
            <>
              <Box sx={{ height: '1px', bgcolor: 'rgba(255,255,255,0.1)', mb: 0.75 }} />
              <Typography sx={{ fontSize: 9, fontWeight: 700, color: '#94a3b8', fontFamily: INTER, textTransform: 'uppercase', letterSpacing: '0.06em', mb: 0.5 }}>
                Avg Price Return at Horizon
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', mb: 0.75 }}>
                {horizonData.map(h => (
                  <Box key={h.label} sx={{
                    textAlign: 'center', p: '3px 4px', borderRadius: '4px',
                    bgcolor: h.avg == null ? 'rgba(255,255,255,0.04)'
                      : h.avg >= 0 ? 'rgba(21,128,61,0.25)' : 'rgba(220,38,38,0.22)',
                  }}>
                    <Typography sx={{ fontSize: 8, color: '#94a3b8', fontFamily: MONO, lineHeight: 1 }}>{h.label}</Typography>
                    <Typography sx={{
                      fontSize: 10, fontWeight: 700, fontFamily: MONO, lineHeight: 1.4,
                      color: h.avg == null ? '#475569' : h.avg >= 0 ? '#86efac' : '#fca5a5',
                    }}>
                      {h.avg == null ? '—' : pct(h.avg)}
                    </Typography>
                    {h.count > 0 && (
                      <Typography sx={{ fontSize: 7, color: '#475569', fontFamily: MONO, lineHeight: 1 }}>
                        n={h.count}
                      </Typography>
                    )}
                  </Box>
                ))}
              </Box>
            </>
          )}

          {/* Avg dynamic score */}
          {avgScore != null && (
            <>
              <Box sx={{ height: '1px', bgcolor: 'rgba(255,255,255,0.1)', mb: 0.75 }} />
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography sx={{ fontSize: 9, color: '#94a3b8', fontFamily: INTER, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Avg Dynamic Score
                </Typography>
                <Typography sx={{
                  fontSize: 12, fontWeight: 700, fontFamily: MONO,
                  color: avgScore >= 230 ? '#86efac' : avgScore >= 190 ? '#93c5fd' : avgScore >= 150 ? '#fde68a' : '#fca5a5',
                }}>
                  {avgScore.toFixed(0)}
                  <Typography component="span" sx={{ fontSize: 9, fontWeight: 400, color: '#64748b', ml: 0.5 }}>
                    {avgScore >= 230 ? 'Tier A' : avgScore >= 190 ? 'Tier B' : avgScore >= 150 ? 'Tier C' : 'Tier D'}
                  </Typography>
                </Typography>
              </Box>
            </>
          )}
        </>
      )}
    </Box>
  );
}

// ── Coinglass-style heat cell with per-TF breakdown ──
function HeatCell({ ret, month, year, candleCount, signals, selectedTfs }) {
  // Group signals by timeframe (only TFs with signals, in canonical order)
  const tfGroups = useMemo(() => {
    const g = {};
    signals.forEach(s => {
      const tf = s._tf || 'unknown';
      if (!g[tf]) g[tf] = { buys: 0, sells: 0 };
      if (s.signal === 'buy') g[tf].buys++;
      else g[tf].sells++;
    });
    return g;
  }, [signals]);

  const activeTfs = TF_ORDER.filter(tf => tfGroups[tf]);
  const totalBuys  = signals.filter(s => s.signal === 'buy').length;
  const totalSells = signals.filter(s => s.signal === 'sell').length;
  const totalSig   = totalBuys + totalSells;

  const isPos     = ret != null && ret >= 0;
  const intensity = ret != null ? Math.min(Math.abs(ret) / 30, 1) : 0;
  const bgGreen   = `rgba(21,128,61,${0.12 + intensity * 0.78})`;
  const bgRed     = `rgba(220,38,38,${0.12 + intensity * 0.72})`;
  const textColor = intensity > 0.42 ? '#fff' : (isPos ? '#15803d' : '#dc2626');

  const cellBg = ret == null ? '#f2f4f8' : (isPos ? bgGreen : bgRed);
  const cellBorder = ret == null
    ? '1px solid #e0e5ef'
    : `1px solid ${isPos ? 'rgba(21,128,61,0.3)' : 'rgba(220,38,38,0.3)'}`;

  const tip = (
    <CellTooltip
      ret={ret} month={month} year={year}
      candleCount={candleCount} signals={signals} selectedTfs={selectedTfs}
    />
  );

  return (
    <Tooltip
      title={tip}
      placement="top"
      arrow
      componentsProps={{ tooltip: { sx: { bgcolor: '#1e293b', border: '1px solid #334155', maxWidth: 340, p: 0 } }, arrow: { sx: { color: '#1e293b' } } }}
    >
      <Box sx={{
        width: '100%',
        bgcolor: cellBg,
        borderRadius: '6px',
        border: cellBorder,
        display: 'flex', flexDirection: 'column',
        cursor: 'default',
        overflow: 'hidden',
        transition: 'filter 0.15s',
        '&:hover': { filter: 'brightness(1.07)' },
      }}>
        {/* Return % */}
        <Box sx={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          py: '8px', px: '4px',
          minHeight: 36,
        }}>
          {ret == null ? (
            <Typography sx={{ color: '#c4cdd9', fontSize: 12, fontFamily: MONO }}>—</Typography>
          ) : (
            <Typography sx={{ color: textColor, fontSize: 12, fontWeight: 700, fontFamily: MONO, lineHeight: 1 }}>
              {ret >= 0 ? '+' : ''}{ret.toFixed(2)}%
            </Typography>
          )}
        </Box>

        {/* Per-TF signal rows */}
        {activeTfs.length > 0 && (
          <Box sx={{
            borderTop: `1px solid ${ret == null ? '#e0e5ef' : 'rgba(255,255,255,0.18)'}`,
            px: '5px', py: '4px',
            display: 'flex', flexDirection: 'column', gap: '2px',
          }}>
            {activeTfs.map(tf => {
              const g = tfGroups[tf];
              const rowTextColor = intensity > 0.55 ? 'rgba(255,255,255,0.9)' : (ret == null ? '#64748b' : textColor);
              return (
                <Box key={tf} sx={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                  {/* TF label */}
                  <Typography sx={{
                    fontSize: 9, fontWeight: 700, fontFamily: MONO, lineHeight: 1,
                    color: intensity > 0.55 ? 'rgba(255,255,255,0.7)' : '#94a3b8',
                    minWidth: 18,
                  }}>
                    {TF_SHORT[tf] || tf}
                  </Typography>
                  {/* Buy count */}
                  {g.buys > 0 && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '1px' }}>
                      <Typography sx={{ fontSize: 8, fontFamily: MONO, lineHeight: 1, color: intensity > 0.55 ? 'rgba(134,239,172,0.9)' : '#15803d' }}>▲</Typography>
                      <Typography sx={{ fontSize: 9, fontWeight: 700, fontFamily: MONO, lineHeight: 1, color: intensity > 0.55 ? 'rgba(134,239,172,0.9)' : '#15803d' }}>{g.buys}</Typography>
                    </Box>
                  )}
                  {/* Sell count */}
                  {g.sells > 0 && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '1px', ml: g.buys > 0 ? '3px' : 0 }}>
                      <Typography sx={{ fontSize: 8, fontFamily: MONO, lineHeight: 1, color: intensity > 0.55 ? 'rgba(252,165,165,0.9)' : '#dc2626' }}>▼</Typography>
                      <Typography sx={{ fontSize: 9, fontWeight: 700, fontFamily: MONO, lineHeight: 1, color: intensity > 0.55 ? 'rgba(252,165,165,0.9)' : '#dc2626' }}>{g.sells}</Typography>
                    </Box>
                  )}
                </Box>
              );
            })}
          </Box>
        )}

        {/* No signals but show placeholder */}
        {activeTfs.length === 0 && totalSig === 0 && ret != null && (
          <Box sx={{ borderTop: `1px solid rgba(255,255,255,0.15)`, px: '5px', py: '3px', textAlign: 'center' }}>
            <Typography sx={{ fontSize: 8, color: intensity > 0.42 ? 'rgba(255,255,255,0.4)' : '#c4cdd9', fontFamily: MONO }}>no signals</Typography>
          </Box>
        )}
      </Box>
    </Tooltip>
  );
}

// ── Summary row cell ──
function SummaryCell({ val, label }) {
  if (val == null) {
    return (
      <Box sx={{
        width: '100%', height: 44, bgcolor: '#f2f4f8', borderRadius: '6px',
        border: '1px solid #e0e5ef', display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <Typography sx={{ color: '#c4cdd9', fontSize: 11, fontFamily: MONO }}>—</Typography>
      </Box>
    );
  }
  const isPos     = val >= 0;
  const intensity = Math.min(Math.abs(val) / 20, 1);
  return (
    <Box sx={{
      width: '100%', height: 44,
      bgcolor: isPos ? `rgba(21,128,61,${0.1 + intensity * 0.55})` : `rgba(220,38,38,${0.1 + intensity * 0.55})`,
      borderRadius: '6px',
      border: `1px solid ${isPos ? '#86efac' : '#fca5a5'}`,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 0.25,
    }}>
      <Typography sx={{ color: '#64748b', fontSize: 9, fontFamily: MONO, lineHeight: 1, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label}
      </Typography>
      <Typography sx={{ color: isPos ? '#15803d' : '#dc2626', fontSize: 12, fontWeight: 700, fontFamily: MONO, lineHeight: 1 }}>
        {val >= 0 ? '+' : ''}{val.toFixed(2)}%
      </Typography>
    </Box>
  );
}

// ── Multi-select pill ──
function Pill({ label, active, onClick }) {
  return (
    <Box onClick={onClick} sx={{
      px: 1.5, py: 0.5,
      borderRadius: '20px',
      border: `1.5px solid ${active ? '#4f7ef8' : '#d1d5db'}`,
      bgcolor: active ? '#eef3ff' : '#fff',
      color: active ? '#4f7ef8' : '#6b7280',
      fontSize: 12, fontWeight: 600, fontFamily: MONO,
      cursor: 'pointer', userSelect: 'none',
      transition: 'all 0.15s',
      whiteSpace: 'nowrap',
      lineHeight: 1.4,
      '&:hover': { border: '1.5px solid #4f7ef8', color: '#4f7ef8', bgcolor: '#eef3ff' },
    }}>
      {label}
    </Box>
  );
}

export default function MonthlyHeatmap({ isActive }) {
  const { assetNames, tfValues, timeframes } = useAppCtx();

  const [ticker,        setTicker]       = useState('');
  const [selectedTfs,   setSelectedTfs]  = useState([]);
  const [priceInterval, setPriceInterval] = useState('');
  const [records,       setRecords]      = useState([]);
  const [signals,       setSignals]      = useState([]);
  const [loading,       setLoading]      = useState(false);
  const [error,         setError]        = useState('');
  const [minScore,      setMinScore]     = useState(0);
  const [scoreInput,    setScoreInput]   = useState('0');
  const [sigTypes,      setSigTypes]     = useState(['buy', 'sell']);

  useEffect(() => {
    if (assetNames.length && !ticker) setTicker(assetNames[0]);
  }, [assetNames, ticker]);

  useEffect(() => {
    if (!tfValues.length) return;
    if (selectedTfs.length === 0) setSelectedTfs([...tfValues]);
    if (!priceInterval || !tfValues.includes(priceInterval)) {
      const best = PRICE_PREFERRED.find(t => tfValues.includes(t)) || tfValues[0];
      setPriceInterval(best);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tfValues]);

  const orderedTfs = useMemo(() => (
    [...tfValues].sort((a, b) => {
      const ai = TF_ORDER.indexOf(a), bi = TF_ORDER.indexOf(b);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    })
  ), [tfValues]);

  const getTfLabel = useCallback((val) => {
    const tf = timeframes.find(t => t.value === val);
    return tf?.displayName || TF_LABELS_FB[val] || val;
  }, [timeframes]);

  const toggleTf    = useCallback((tf) => {
    setSelectedTfs(prev => prev.includes(tf)
      ? (prev.length > 1 ? prev.filter(t => t !== tf) : prev)
      : [...prev, tf]);
  }, []);
  const selectAll   = useCallback(() => setSelectedTfs([...tfValues]), [tfValues]);
  const clearAll    = useCallback(() => setSelectedTfs(tfValues.length ? [tfValues[0]] : []), [tfValues]);
  const allSelected = selectedTfs.length === tfValues.length;

  const selectedTfsKey = JSON.stringify([...selectedTfs].sort());

  const fetchData = useCallback(async () => {
    if (!ticker || !priceInterval || selectedTfs.length === 0) return;
    setLoading(true);
    setError('');
    try {
      const today = new Date();
      const toStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;

      const [candleRes, ...sigResults] = await Promise.all([
        fetch(API.getData, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticker,
            interval: priceInterval,
            from_datetime: '2010-01-01T00:00:00',
            to_datetime:   toStr + 'T23:59:59',
          }),
        }).then(r => r.json()),
        ...selectedTfs.map(tf =>
          apiFetch(`${API.backtestResults}?${new URLSearchParams({ ticker, chart_interval: tf, limit: 99999 })}`)
            .catch(() => null)
        ),
      ]);

      setRecords(Array.isArray(candleRes.records) ? candleRes.records : []);

      const allSig = sigResults
        .filter(Boolean)
        .flatMap((data, i) => {
          const rows = data?.data?.results || data?.results || [];
          return rows.map(r => ({ ...r, _tf: selectedTfs[i] }));
        });
      setSignals(allSig);
    } catch (e) {
      setError(e.message || 'Failed to load data');
      setRecords([]);
      setSignals([]);
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticker, priceInterval, selectedTfs]);

  useEffect(() => {
    if (isActive && ticker && priceInterval && selectedTfs.length > 0) fetchData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, ticker, priceInterval, selectedTfsKey]);

  // Group candles by year → month, sorted ascending
  const { years, grid } = useMemo(() => {
    const map = {};
    records.forEach(rec => {
      const ts = rec.candle_close_ts;
      if (!ts) return;
      const d = new Date(ts.endsWith('Z') ? ts : ts + 'Z');
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      if (!map[y]) map[y] = Array.from({ length: 12 }, () => []);
      map[y][m].push({ ...rec, _ts: d });
    });
    Object.values(map).forEach(months => months.forEach(arr => arr.sort((a, b) => a._ts - b._ts)));
    const years = Object.keys(map).map(Number).sort((a, b) => b - a);
    return { years, grid: map };
  }, [records]);

  // Build day-of-week win rate map from ALL raw signals (24-candle horizon, same as Results Viewer)
  const dayWrMap = useMemo(() => {
    const map = {};
    DOW_LABELS.forEach((label, idx) => {
      ['buy', 'sell'].forEach(sig => {
        const rows = signals.filter(r => getDayIdx(r.candle_close_ts) === idx && r.signal === sig);
        const vals = rows.map(r => {
          const n = getHorizonReturn(r, '24_candles');
          if (n === null) return null;
          return sig === 'buy' ? n > 0 : n < 0;
        }).filter(v => v !== null);
        map[`${label}|${sig}`] = vals.length ? (vals.filter(Boolean).length / vals.length) * 100 : null;
      });
    });
    return map;
  }, [signals]);

  // Enrich every signal with dayBonus + dynScore once (same formula as Results Viewer)
  const enrichedSignals = useMemo(() => (
    signals.map(s => {
      const dayBonus = calcDayBonus(s, dayWrMap);
      return { ...s, dayBonus, dynScore: (s.confidence || 100) + calcF1F5(s) + dayBonus };
    })
  ), [signals, dayWrMap]);

  // Filter signals by minimum dynamic score
  const filteredSignals = useMemo(() => (
    minScore > 0 ? enrichedSignals.filter(s => s.dynScore >= minScore) : enrichedSignals
  ), [enrichedSignals, minScore]);

  // Filter by direction (buy / sell)
  const displaySignals = useMemo(() => (
    sigTypes.length === 2 ? filteredSignals : filteredSignals.filter(s => sigTypes.includes(s.signal))
  ), [filteredSignals, sigTypes]);

  const toggleSigType = useCallback((type) => {
    setSigTypes(prev => {
      if (prev.includes(type)) {
        return prev.length > 1 ? prev.filter(t => t !== type) : prev; // keep at least one
      }
      return [...prev, type];
    });
  }, []);

  // Group signals by year → month
  const sigGrid = useMemo(() => {
    const map = {};
    displaySignals.forEach(s => {
      const ts = s.candle_close_ts;
      if (!ts) return;
      const d = new Date(ts.endsWith('Z') ? ts : ts + 'Z');
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      if (!map[y]) map[y] = Array.from({ length: 12 }, () => []);
      map[y][m].push(s);
    });
    return map;
  }, [displaySignals]);

  const returnGrid = useMemo(() => {
    const g = {};
    years.forEach(y => { g[y] = (grid[y] || []).map(calcMonthlyReturn); });
    return g;
  }, [years, grid]);

  const colAgg = useMemo(() => (
    MONTHS.map((_, mi) => {
      const rets = years.map(y => returnGrid[y]?.[mi]).filter(v => v != null);
      return { avg: avgArr(rets), med: median(rets) };
    })
  ), [years, returnGrid]);

  const totalSignals   = displaySignals.length;
  const totalRawSigs   = enrichedSignals.length;
  const scoreFiltered  = minScore > 0;
  const dirFiltered    = sigTypes.length < 2;
  const COL_W  = 92;
  const YEAR_W = 58;

  return (
    <Box sx={{ p: 3, minHeight: '100vh', bgcolor: '#f2f4f8' }}>
      {/* Header */}
      <Box sx={{ mb: 3 }}>
        <Typography sx={{ fontSize: 20, fontWeight: 700, color: '#0f172a', fontFamily: INTER, letterSpacing: '-0.3px' }}>
          Monthly Returns Heatmap
        </Typography>
        <Typography sx={{ fontSize: 12, color: '#64748b', mt: 0.25, fontFamily: INTER }}>
          Monthly price return (open → close) · Price: {getTfLabel(priceInterval)} · Signals: {selectedTfs.length === tfValues.length ? 'All timeframes' : `${selectedTfs.length} TF${selectedTfs.length !== 1 ? 's' : ''}`}
          {scoreFiltered && (
            <Box component="span" sx={{ ml: 1, px: 0.75, py: '1px', bgcolor: '#fef3c7', border: '1px solid #f59e0b', borderRadius: '4px', color: '#92400e', fontSize: 10, fontFamily: MONO }}>
              Score ≥ {minScore}
            </Box>
          )}
          {dirFiltered && (
            <Box component="span" sx={{
              ml: 1, px: 0.75, py: '1px', borderRadius: '4px', fontSize: 10, fontFamily: MONO,
              ...(sigTypes[0] === 'buy'
                ? { bgcolor: '#f0fdf4', border: '1px solid #22c55e', color: '#15803d' }
                : { bgcolor: '#fef2f2', border: '1px solid #f87171', color: '#dc2626' }),
            }}>
              {sigTypes[0] === 'buy' ? '▲ Buy only' : '▼ Sell only'}
            </Box>
          )}
        </Typography>
      </Box>

      {/* Controls bar */}
      <Box sx={{
        display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap', alignItems: 'center',
        bgcolor: '#fff', border: '1px solid #e0e5ef', borderRadius: '10px',
        px: 2, py: 1.5, boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
      }}>
        {/* Ticker */}
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <InputLabel sx={{ color: '#64748b', fontSize: 13, fontFamily: INTER }}>Ticker</InputLabel>
          <Select
            value={ticker} label="Ticker" onChange={e => setTicker(e.target.value)}
            sx={{
              fontSize: 13, fontFamily: MONO, fontWeight: 700, bgcolor: '#fff', color: '#0f172a',
              '& .MuiOutlinedInput-notchedOutline': { borderColor: '#d1d5db', borderRadius: '8px' },
              '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#4f7ef8' },
              '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#4f7ef8' },
              '& .MuiSvgIcon-root': { color: '#94a3b8' },
            }}
            MenuProps={{ PaperProps: { sx: { bgcolor: '#fff', border: '1px solid #e0e5ef', boxShadow: '0 8px 24px rgba(0,0,0,0.12)', borderRadius: '8px' } } }}
          >
            {assetNames.map(a => (
              <MenuItem key={a} value={a} sx={{ fontSize: 13, fontFamily: MONO, fontWeight: 600, color: '#0f172a' }}>{a}</MenuItem>
            ))}
          </Select>
        </FormControl>

        <Box sx={{ width: '1px', height: 26, bgcolor: '#e0e5ef', flexShrink: 0 }} />

        {/* Price interval */}
        <FormControl size="small" sx={{ minWidth: 120 }}>
          <InputLabel sx={{ color: '#64748b', fontSize: 12, fontFamily: INTER }}>Price Data</InputLabel>
          <Select
            value={priceInterval} label="Price Data" onChange={e => setPriceInterval(e.target.value)}
            sx={{
              fontSize: 12, fontFamily: MONO, fontWeight: 600, bgcolor: '#fff', color: '#0f172a',
              '& .MuiOutlinedInput-notchedOutline': { borderColor: '#d1d5db', borderRadius: '8px' },
              '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#4f7ef8' },
              '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#4f7ef8' },
              '& .MuiSvgIcon-root': { color: '#94a3b8' },
            }}
            MenuProps={{ PaperProps: { sx: { bgcolor: '#fff', border: '1px solid #e0e5ef', boxShadow: '0 8px 24px rgba(0,0,0,0.12)', borderRadius: '8px' } } }}
          >
            {orderedTfs.map(tf => (
              <MenuItem key={tf} value={tf} sx={{ fontSize: 12, fontFamily: MONO, fontWeight: 600, color: '#0f172a' }}>{getTfLabel(tf)}</MenuItem>
            ))}
          </Select>
        </FormControl>

        <Box sx={{ width: '1px', height: 26, bgcolor: '#e0e5ef', flexShrink: 0 }} />

        {/* Signal TF multi-select pills */}
        <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
          <Typography sx={{ fontSize: 11, color: '#94a3b8', fontFamily: INTER, whiteSpace: 'nowrap' }}>Signals:</Typography>
          {orderedTfs.map(tf => (
            <Pill key={tf} label={getTfLabel(tf)} active={selectedTfs.includes(tf)} onClick={() => toggleTf(tf)} />
          ))}
          <Box sx={{ width: '1px', height: 18, bgcolor: '#e0e5ef', mx: 0.25 }} />
          <Box
            onClick={allSelected ? clearAll : selectAll}
            sx={{
              px: 1.25, py: 0.4, borderRadius: '20px', cursor: 'pointer',
              border: '1.5px solid #94a3b8', color: '#64748b', bgcolor: '#f7f9fc',
              fontSize: 11, fontWeight: 600, fontFamily: INTER, userSelect: 'none', whiteSpace: 'nowrap',
              '&:hover': { border: '1.5px solid #4f7ef8', color: '#4f7ef8', bgcolor: '#eef3ff' },
            }}
          >
            {allSelected ? 'Clear' : 'All'}
          </Box>
        </Box>

        <Box sx={{ width: '1px', height: 26, bgcolor: '#e0e5ef', flexShrink: 0 }} />

        {/* Dynamic score filter */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
          <Typography sx={{ fontSize: 11, color: '#94a3b8', fontFamily: INTER, whiteSpace: 'nowrap' }}>Min Score:</Typography>
          {/* Text input */}
          <Box
            component="input"
            type="number"
            min={0}
            step={10}
            value={scoreInput}
            onChange={e => {
              setScoreInput(e.target.value);
              const n = parseInt(e.target.value, 10);
              setMinScore(isNaN(n) || n < 0 ? 0 : n);
            }}
            sx={{
              width: 58, height: 30, px: 1, border: `1.5px solid ${minScore > 0 ? '#f59e0b' : '#d1d5db'}`,
              borderRadius: '8px', fontSize: 12, fontFamily: MONO, fontWeight: 700,
              color: minScore > 0 ? '#92400e' : '#0f172a',
              bgcolor: minScore > 0 ? '#fef3c7' : '#fff',
              outline: 'none', textAlign: 'center',
              '&:focus': { borderColor: '#4f7ef8' },
              '&::-webkit-inner-spin-button,&::-webkit-outer-spin-button': { opacity: 1 },
            }}
          />
          {/* Tier preset chips */}
          {[
            { label: 'Any',  val: 0,   color: '#94a3b8', bg: '#f7f9fc', active: minScore === 0 },
            { label: 'D+',   val: 100, color: '#f97316', bg: '#fff7ed', active: minScore === 100 },
            { label: 'C+',   val: 150, color: '#eab308', bg: '#fef9c3', active: minScore === 150 },
            { label: 'B+',   val: 190, color: '#3b82f6', bg: '#eff6ff', active: minScore === 190 },
            { label: 'A+',   val: 230, color: '#22c55e', bg: '#f0fdf4', active: minScore === 230 },
          ].map(p => (
            <Box
              key={p.label}
              onClick={() => { setMinScore(p.val); setScoreInput(String(p.val)); }}
              sx={{
                px: 1, py: '3px', borderRadius: '6px', cursor: 'pointer', userSelect: 'none',
                border: `1.5px solid ${p.active ? p.color : '#e2e8f0'}`,
                bgcolor: p.active ? p.bg : '#f7f9fc',
                color: p.active ? p.color : '#94a3b8',
                fontSize: 10, fontWeight: 700, fontFamily: MONO,
                transition: 'all 0.12s',
                '&:hover': { borderColor: p.color, color: p.color, bgcolor: p.bg },
              }}
            >
              {p.label}
            </Box>
          ))}
        </Box>

        <Box sx={{ width: '1px', height: 26, bgcolor: '#e0e5ef', flexShrink: 0 }} />

        {/* Buy / Sell direction filter */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
          <Typography sx={{ fontSize: 11, color: '#94a3b8', fontFamily: INTER, whiteSpace: 'nowrap' }}>Direction:</Typography>
          {[
            { type: 'buy',  label: '▲ Buy',  activeColor: '#15803d', activeBg: '#f0fdf4', activeBorder: '#22c55e' },
            { type: 'sell', label: '▼ Sell', activeColor: '#dc2626', activeBg: '#fef2f2', activeBorder: '#f87171' },
          ].map(({ type, label, activeColor, activeBg, activeBorder }) => {
            const active = sigTypes.includes(type);
            return (
              <Box
                key={type}
                onClick={() => toggleSigType(type)}
                sx={{
                  px: 1.25, py: '4px', borderRadius: '8px', cursor: 'pointer', userSelect: 'none',
                  border: `1.5px solid ${active ? activeBorder : '#e2e8f0'}`,
                  bgcolor: active ? activeBg : '#f7f9fc',
                  color: active ? activeColor : '#94a3b8',
                  fontSize: 11, fontWeight: 700, fontFamily: MONO,
                  transition: 'all 0.12s',
                  opacity: active ? 1 : 0.55,
                  '&:hover': { borderColor: activeBorder, color: activeColor, bgcolor: activeBg, opacity: 1 },
                }}
              >
                {label}
              </Box>
            );
          })}
        </Box>

        {loading && <CircularProgress size={18} sx={{ color: '#4f7ef8', ml: 0.5 }} />}

        {/* Stats chip */}
        {!loading && records.length > 0 && (
          <Box sx={{
            ml: 'auto', px: 1.5, py: 0.5, borderRadius: '8px',
            bgcolor: '#f7f9fc', border: '1px solid #e0e5ef',
            display: 'flex', gap: 1.5, alignItems: 'center',
          }}>
            <Typography sx={{ fontSize: 11, color: '#64748b', fontFamily: INTER }}>
              <span style={{ color: '#0f172a', fontWeight: 700 }}>{records.length.toLocaleString()}</span> candles
            </Typography>
            <Box sx={{ width: 1, height: 12, bgcolor: '#e0e5ef' }} />
            <Typography sx={{ fontSize: 11, color: '#64748b', fontFamily: INTER }}>
              <span style={{ color: '#0f172a', fontWeight: 700 }}>{years.length}</span> years
            </Typography>
            <Box sx={{ width: 1, height: 12, bgcolor: '#e0e5ef' }} />
            <Typography sx={{ fontSize: 11, color: '#64748b', fontFamily: INTER }}>
              <span style={{ color: scoreFiltered ? '#f59e0b' : '#0f172a', fontWeight: 700 }}>{totalSignals.toLocaleString()}</span>
              {scoreFiltered && (
                <span style={{ color: '#94a3b8' }}> / {totalRawSigs.toLocaleString()}</span>
              )}
              {' '}signals
            </Typography>
            <Box sx={{ width: 1, height: 12, bgcolor: '#e0e5ef' }} />
            <Typography sx={{ fontSize: 11, color: '#94a3b8', fontFamily: MONO }}>
              {ticker} · {getTfLabel(priceInterval)}
            </Typography>
          </Box>
        )}
      </Box>

      {error && (
        <Box sx={{ mb: 2, p: 2, bgcolor: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '8px' }}>
          <Typography sx={{ fontSize: 13, color: '#dc2626', fontFamily: MONO }}>{error}</Typography>
        </Box>
      )}

      {!loading && years.length === 0 && !error && ticker && (
        <Box sx={{ p: 6, textAlign: 'center', bgcolor: '#fff', borderRadius: '12px', border: '1px solid #e0e5ef' }}>
          <Typography sx={{ fontSize: 14, color: '#94a3b8', fontFamily: INTER }}>
            No candle data found for <strong>{ticker}</strong> · {getTfLabel(priceInterval)}
          </Typography>
          <Typography sx={{ fontSize: 12, color: '#c4cdd9', mt: 1, fontFamily: INTER }}>
            Upload data for this ticker &amp; timeframe via the Upload or Backtest pages
          </Typography>
        </Box>
      )}

      {/* ── Heatmap grid ── */}
      {years.length > 0 && (
        <Box sx={{
          bgcolor: '#fff', border: '1px solid #e0e5ef',
          borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
          p: 2.5, overflowX: 'auto',
        }}>
          {/* Legend */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
              <Typography sx={{ fontSize: 10, fontWeight: 700, fontFamily: MONO, color: '#15803d' }}>▲N</Typography>
              <Typography sx={{ fontSize: 10, color: '#64748b', fontFamily: INTER }}>Buy signals</Typography>
            </Box>
            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
              <Typography sx={{ fontSize: 10, fontWeight: 700, fontFamily: MONO, color: '#dc2626' }}>▼N</Typography>
              <Typography sx={{ fontSize: 10, color: '#64748b', fontFamily: INTER }}>Sell signals</Typography>
            </Box>
            <Typography sx={{ fontSize: 10, color: '#94a3b8', fontFamily: INTER }}>
              · per timeframe shown in each cell · hover for horizon % & dynamic score
            </Typography>
          </Box>

          <Box sx={{ minWidth: YEAR_W + 12 * COL_W + 30 }}>
            {/* Month headers */}
            <Box sx={{ display: 'flex', gap: '3px', mb: '5px', pl: `${YEAR_W + 6}px` }}>
              {MONTHS.map(m => (
                <Box key={m} sx={{ width: COL_W, flexShrink: 0, textAlign: 'center' }}>
                  <Typography sx={{ fontSize: 11, fontWeight: 700, color: '#64748b', fontFamily: INTER, letterSpacing: '.04em' }}>
                    {m}
                  </Typography>
                </Box>
              ))}
            </Box>

            {/* Year rows */}
            {years.map(y => (
              <Box key={y} sx={{ display: 'flex', gap: '3px', mb: '3px', alignItems: 'stretch' }}>
                <Box sx={{ width: YEAR_W, flexShrink: 0, textAlign: 'right', pr: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                  <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#334155', fontFamily: MONO, lineHeight: 1 }}>{y}</Typography>
                </Box>
                {MONTHS.map((_, mi) => {
                  const candles    = (grid[y] || [])[mi] || [];
                  const monthSigs  = (sigGrid[y] || [])[mi] || [];
                  return (
                    <Box key={mi} sx={{ width: COL_W, flexShrink: 0 }}>
                      <HeatCell
                        ret={returnGrid[y]?.[mi] ?? null}
                        month={mi}
                        year={y}
                        candleCount={candles.length}
                        signals={monthSigs}
                        selectedTfs={selectedTfs}
                      />
                    </Box>
                  );
                })}
              </Box>
            ))}

            {/* Divider */}
            <Box sx={{ height: '1px', bgcolor: '#e0e5ef', my: 1.5, ml: `${YEAR_W + 6}px` }} />

            {/* Average row */}
            <Box sx={{ display: 'flex', gap: '3px', mb: '3px', alignItems: 'center' }}>
              <Box sx={{ width: YEAR_W, flexShrink: 0, textAlign: 'right', pr: 1.5 }}>
                <Typography sx={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', fontFamily: MONO }}>AVG</Typography>
              </Box>
              {colAgg.map((agg, mi) => (
                <Box key={mi} sx={{ width: COL_W, flexShrink: 0 }}>
                  <SummaryCell val={agg.avg} label="Avg" />
                </Box>
              ))}
            </Box>

            {/* Median row */}
            <Box sx={{ display: 'flex', gap: '3px', mb: '3px', alignItems: 'center' }}>
              <Box sx={{ width: YEAR_W, flexShrink: 0, textAlign: 'right', pr: 1.5 }}>
                <Typography sx={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', fontFamily: MONO }}>MED</Typography>
              </Box>
              {colAgg.map((agg, mi) => (
                <Box key={mi} sx={{ width: COL_W, flexShrink: 0 }}>
                  <SummaryCell val={agg.med} label="Med" />
                </Box>
              ))}
            </Box>
          </Box>
        </Box>
      )}
    </Box>
  );
}
