import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Box, Grid, Typography, Button, MenuItem, Select,
  CircularProgress, TextField, Chip,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import FilterListIcon from '@mui/icons-material/FilterList';
import { useAppCtx } from '../context/AppContext';
import { API, INTERVALS, fmt } from '../api';
import { PageHeader, Card, Alert, DataTable, SignalBadge, ConfBadge, MetricGrid, DateRangePicker } from '../components/UI';

const MONO = "'JetBrains Mono','Fira Code',monospace";

// ── colour helpers ────────────────────────────────────────────────────────────
const WR_COLOR  = wr  => wr  >= 75 ? '#15803d' : wr  >= 60 ? '#0369a1' : wr  >= 50 ? '#b45309' : '#dc2626';
const RET_COLOR = ret => ret >= 0   ? '#15803d' : '#dc2626';

const TIER_META = {
  A: { label:'Tier A',  desc:'Premium',  score:'≥230', action:'Full position',       color:'#15803d', bg:'#dcfce7', border:'#86efac' },
  B: { label:'Tier B',  desc:'Standard', score:'190–229', action:'Standard position', color:'#1d4ed8', bg:'#dbeafe', border:'#93c5fd' },
  C: { label:'Tier C',  desc:'Weak',     score:'150–189', action:'Reduce 50%',        color:'#b45309', bg:'#fef3c7', border:'#fde68a' },
  D: { label:'Tier D',  desc:'Noise',    score:'<150',  action:'Skip',                color:'#dc2626', bg:'#fee2e2', border:'#fca5a5' },
};

const SESSION_DEF = {
  asia:   { label:'Asia',   range:'00–05 UTC', hours:[0,1,2,3,4],               color:'#0369a1', bg:'#e0f2fe', border:'#7dd3fc' },
  london: { label:'London', range:'07–11 UTC', hours:[7,8,9,10,11],             color:'#7c3aed', bg:'#f3e8ff', border:'#c4b5fd' },
  ny:     { label:'NY',     range:'13–20 UTC', hours:[13,14,15,16,17,18,19,20], color:'#b45309', bg:'#fef3c7', border:'#fde68a' },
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

const DOW_LABELS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const jsDayToIdx = { 1:0, 2:1, 3:2, 4:3, 5:4, 6:5, 0:6 };

// ── pure helpers ──────────────────────────────────────────────────────────────
function getDayIdx(ts) { if (!ts) return -1; return jsDayToIdx[new Date(ts).getUTCDay()]; }
function getUtcHour(ts) { return new Date(ts).getUTCHours(); }
function inSession(ts, key) { return SESSION_DEF[key].hours.includes(getUtcHour(ts)); }

function getReturn(row, hKey) {
  const hd = row.candle_data?.future_performance_data?.horizons?.[hKey];
  if (!hd?.available) return null;
  const v = hd.price_movement?.final_return_percent;
  const n = parseFloat(v);
  return isNaN(n) ? null : n;
}

function calcStats(rows, hKey) {
  const vals = rows.map(r => {
    const n = getReturn(r, hKey);
    if (n === null) return null;
    return { raw: n, isProfit: r.signal === 'buy' ? n > 0 : n < 0 };
  }).filter(Boolean);
  if (!vals.length) return null;
  const profits = vals.filter(v => v.isProfit).map(v => v.raw);
  const losses  = vals.filter(v => !v.isProfit).map(v => v.raw);
  const raws    = vals.map(v => v.raw);
  const avg = arr => arr.length ? (arr.reduce((a,b)=>a+b,0)/arr.length).toFixed(2) : null;
  return {
    total: vals.length, wins: profits.length, losses: losses.length,
    winRate: (profits.length/vals.length*100).toFixed(1),
    avgReturn: avg(raws), avgWin: avg(profits), avgLoss: avg(losses),
    best: Math.max(...raws).toFixed(2), worst: Math.min(...raws).toFixed(2),
  };
}

function calcF1F5(row) {
  const data = row.candle_data || {};
  const sig  = row.signal;
  let f1=0,f2=0,f3=0,f4=0,f5=0;
  const rsi = data.rsi;
  if (rsi != null) {
    if (sig==='buy') { if(rsi<20)f1=30; else if(rsi<25)f1=20; else if(rsi<30)f1=5; }
    else { if(rsi>82)f1=30; else if(rsi>=78)f1=20; else if(rsi>=72)f1=5; else if(rsi>=65)f1=-10; }
  }
  const adx = data.adx_data?.adx;
  if (adx!=null) { if(adx>=55)f2=30; else if(adx>=40)f2=20; else if(adx>=30)f2=10; }
  const pc = Math.abs(data.divergence_data?.price_change_percent ?? 0);
  if(pc>10)f3=30; else if(pc>=5)f3=20; else if(pc>=2)f3=10; else if(pc<1&&pc>=0.5)f3=-15;
  const sk = data.srsi_k;
  if (sk!=null) {
    if(sig==='buy') { if(sk<5)f4=20; else if(sk<=10)f4=10; }
    else { if(sk>95)f4=20; else if(sk>=90)f4=10; }
  }
  const bbp = data.bb_data?.bbp;
  if (bbp!=null) {
    if(sig==='buy') { if(bbp<-0.15)f5=20; else if(bbp<=-0.05)f5=10; }
    else { if(bbp>1.15)f5=20; else if(bbp>=1.05)f5=10; }
  }
  return { f1,f2,f3,f4,f5, total:f1+f2+f3+f4+f5 };
}

function getTier(score) {
  if (score>=230) return 'A';
  if (score>=190) return 'B';
  if (score>=150) return 'C';
  return 'D';
}

function calcDayBonus(row, dayWrMap) {
  const idx = getDayIdx(row.candle_close_ts); if (idx<0) return 0;
  const key = `${DOW_LABELS[idx]}|${row.signal}`;
  const wr  = dayWrMap[key] ?? null; if (wr===null) return 0;
  if (wr>=75) return 20; if (wr>=60) return 10; if (wr>=50) return 0;
  if (wr>=40) return -10; return -20;
}

function calcDynScore(row, dayBonus=0) {
  return (row.confidence||100) + calcF1F5(row).total + dayBonus;
}

// ── small reusable atoms ──────────────────────────────────────────────────────
function Pill({ children, color='#475569', bg='#f1f5f9', border='#e2e8f0', size='sm', onClick, active }) {
  const pad = size==='lg' ? '10px 18px' : size==='md' ? '7px 14px' : '4px 10px';
  const fs  = size==='lg' ? 14 : size==='md' ? 12 : 11;
  return (
    <Box onClick={onClick} sx={{
      display:'inline-flex', alignItems:'center', px: size==='lg'?2.25:size==='md'?1.75:1.25,
      py: size==='lg'?1.25:size==='md'?0.875:0.5,
      borderRadius: size==='lg'?'12px':size==='md'?'10px':'8px',
      border:`1.5px solid ${active ? color : border}`,
      bgcolor: active ? bg : '#fff',
      color: active ? color : '#64748b',
      fontWeight: 700, fontSize: fs, cursor: onClick?'pointer':'default',
      transition:'all .15s', userSelect:'none',
      '&:hover': onClick ? { borderColor:color, bgcolor:bg, color } : {},
    }}>{children}</Box>
  );
}

function TierBadge({ score }) {
  const t = getTier(score);
  const m = TIER_META[t];
  return (
    <Box sx={{ display:'inline-flex', alignItems:'center', gap:0.5, px:1, py:0.3,
      borderRadius:'8px', bgcolor:m.bg, border:`1.5px solid ${m.border}` }}>
      <Typography sx={{ fontWeight:900, fontSize:12, color:m.color, fontFamily:MONO }}>{t}</Typography>
      <Typography sx={{ fontSize:11, color:m.color, fontWeight:600 }}>{score}</Typography>
    </Box>
  );
}

function StatBox({ label, value, color='#1d4ed8', sub }) {
  const bg = { '#15803d':'#f0fdf4','#dc2626':'#fef2f2','#1d4ed8':'#eff6ff','#7c3aed':'#f5f3ff','#b45309':'#fffbeb' };
  const bd = { '#15803d':'#86efac','#dc2626':'#fca5a5','#1d4ed8':'#93c5fd','#7c3aed':'#c4b5fd','#b45309':'#fde68a' };
  return (
    <Box sx={{ flex:1, minWidth:110, p:'14px 16px', borderRadius:'12px',
      bgcolor:bg[color]||'#f8fafc', border:`1.5px solid ${bd[color]||'#e2e8f0'}` }}>
      <Typography sx={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', color, mb:0.5 }}>{label}</Typography>
      <Typography sx={{ fontSize:22, fontWeight:800, color, fontFamily:MONO, lineHeight:1 }}>{value}</Typography>
      {sub && <Typography sx={{ fontSize:10, color:'#94a3b8', mt:0.4 }}>{sub}</Typography>}
    </Box>
  );
}

function WinBar({ wr, n }) {
  const c = WR_COLOR(wr);
  return (
    <Box>
      <Box sx={{ display:'flex', justifyContent:'space-between', mb:0.4 }}>
        <Typography sx={{ fontSize:12, fontWeight:800, color:c, fontFamily:MONO }}>{n>0?`${parseFloat(wr).toFixed(0)}%`:'—'}</Typography>
        <Typography sx={{ fontSize:10, color:'#94a3b8' }}>n={n}</Typography>
      </Box>
      <Box sx={{ height:6, borderRadius:3, bgcolor:'#e2e8f0', overflow:'hidden' }}>
        {n>0 && <Box sx={{ height:'100%', width:`${Math.min(parseFloat(wr),100)}%`, bgcolor:c, borderRadius:3 }}/>}
      </Box>
    </Box>
  );
}

// ── Section label ─────────────────────────────────────────────────────────────
function SectionLabel({ children, icon }) {
  return (
    <Box sx={{ display:'flex', alignItems:'center', gap:1, mb:1.5 }}>
      {icon && <Typography sx={{ fontSize:16 }}>{icon}</Typography>}
      <Typography sx={{ fontSize:11, fontWeight:800, textTransform:'uppercase', letterSpacing:'.1em', color:'#475569' }}>
        {children}
      </Typography>
      <Box sx={{ flex:1, height:'1px', bgcolor:'#e2e8f0', ml:1 }} />
    </Box>
  );
}

// ── Big selector pill row (like ticker/interval tabs) ─────────────────────────
function HorizonPicker({ value, onChange }) {
  return (
    <Box sx={{ display:'flex', gap:1, flexWrap:'wrap' }}>
      {HORIZONS.map(h => (
        <Box key={h.key} onClick={() => onChange(h.key)} sx={{
          px:2, py:1, borderRadius:'10px', cursor:'pointer', fontFamily:MONO,
          fontSize:13, fontWeight:800,
          bgcolor: value===h.key ? '#0f172a' : '#f8fafc',
          color:   value===h.key ? '#fff'    : '#64748b',
          border: `2px solid ${value===h.key ? '#0f172a' : '#e2e8f0'}`,
          transition:'all .15s',
          '&:hover': { borderColor:'#334155', color:'#0f172a' },
        }}>{h.label}</Box>
      ))}
    </Box>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function BacktestResults({ isActive }) {
  const { ticker, setTicker, interval, setInterval, fromDate, setFromDate, toDate, setToDate, assetNames, tfValues } = useAppCtx();
  const [signal,      setSignal]      = useState('');
  const [rulesetNum,  setRulesetNum]  = useState('');
  const [limit,       setLimit]       = useState('1000');
  const [loading,     setLoading]     = useState(false);
  const [results,     setResults]     = useState([]);
  const [stats,       setStats]       = useState(null);
  const [error,       setError]       = useState('');
  const [refreshing,  setRefreshing]  = useState(false);
  const [refreshMsg,  setRefreshMsg]  = useState('');
  const prevActive = useRef(false);
  const lastLoadedKey = useRef(null);

  const doQuery = useCallback(async () => {
    if (!ticker) return;
    setLoading(true); setResults([]); setStats(null); setError('');
    const p = new URLSearchParams();
    p.append('ticker', ticker); p.append('chart_interval', interval); p.append('limit', limit);
    if (fromDate) p.append('from_date', fromDate);
    if (toDate)   p.append('to_date', toDate);
    if (signal)      p.append('signal', signal);
    if (rulesetNum)  p.append('ruleset_number', rulesetNum);
    try {
      const r = await fetch(`${API.backtestResults}?${p}`).then(r => r.json());
      if (r.status==='success' && r.data?.results?.length) { setResults(r.data.results); setStats(r.data.statistics||null); }
      else if (r.status==='success') setResults([]);
      else setError(r.message||'Query failed');
    } catch(e) { setError(e.message); }
    finally { setLoading(false); }
  }, [ticker, interval, fromDate, toDate, signal, rulesetNum, limit]);

  const loadWithCache = useCallback(async (force=false) => {
    if (!ticker || !fromDate || !toDate) return;
    const key = `${ticker}|${interval}|${fromDate}|${toDate}`;
    if (!force && lastLoadedKey.current===key) return;
    lastLoadedKey.current = key;
    await doQuery();
  }, [ticker, interval, fromDate, toDate, doQuery]);

  useEffect(() => {
    if (isActive===false || !ticker || !fromDate || !toDate) return;
    void loadWithCache(false);
  }, [isActive, ticker, interval, fromDate, toDate, loadWithCache]);

  useEffect(() => {
    const nowActive = isActive!==false;
    if (nowActive && prevActive.current===false) {
      lastLoadedKey.current = null;
      if (ticker && fromDate && toDate) void loadWithCache(true);
    }
    prevActive.current = nowActive;
  }, [isActive, ticker, interval, fromDate, toDate, loadWithCache]);

  const cols = [
    { label:'#', key:'id', style:{width:50},
      render: r => <Typography sx={{fontFamily:MONO,fontSize:11,color:'#94a3b8'}}>{r.id}</Typography> },
    { label:'Date (PDT)', render: r => <Typography sx={{fontFamily:MONO,fontSize:11,whiteSpace:'nowrap',color:'#475569'}}>{fmt.ts(r.candle_close_ts)}</Typography> },
    { label:'Ticker',    render: r => <Typography fontWeight={700} sx={{fontSize:13}}>{r.ticker}</Typography> },
    { label:'Interval',  render: r => <Typography sx={{fontFamily:MONO,fontSize:12}}>{r.chart_interval}</Typography> },
    { label:'Signal',    render: r => <SignalBadge signal={r.signal} /> },
    { label:'Close',     render: r => <Typography sx={{fontFamily:MONO,fontSize:12,fontWeight:600}}>${fmt.price(r.close)}</Typography> },
    { label:'Confidence',render: r => <ConfBadge value={r.confidence} /> },
    { label:'Ruleset',   render: r => <Typography sx={{fontFamily:MONO,fontSize:11,color:'#1d4ed8',fontWeight:700}}>{r.ruleset_number}</Typography> },
    { label:'Rule name', render: r => <Typography sx={{fontSize:11,color:'#64748b',maxWidth:220,overflow:'hidden',textOverflow:'ellipsis',display:'block'}}>{r.ruleset_name||'—'}</Typography> },
    ...['6_candles','12_candles','18_candles','24_candles','48_candles','60_candles','72_candles'].map((h,i) => ({
      label: ['6C','12C','18C','24C','48C','60C','72C'][i],
      style: { minWidth:68, textAlign:'center' },
      render: r => {
        const hd = r.candle_data?.future_performance_data?.horizons?.[h];
        if (!hd?.available) return <Typography sx={{fontFamily:MONO,fontSize:11,color:'#cbd5e1'}}>—</Typography>;
        const v = hd.price_movement?.final_return_percent;
        if (v==null) return <Typography sx={{fontFamily:MONO,fontSize:11,color:'#cbd5e1'}}>—</Typography>;
        const n = parseFloat(v);
        const color = n===0?'#64748b':n>0?'#15803d':'#dc2626';
        return <Typography sx={{fontFamily:MONO,fontSize:12,fontWeight:700,color}}>{n>=0?'+':''}{n.toFixed(2)}%</Typography>;
      },
    })),
  ];

  return (
    <Box sx={{ p:3 }}>
      <PageHeader title="Backtest Results" sub="Query, filter and analyse all stored signal matches" />

      {/* ── TOP FILTER CARD ── */}
      <Card title="Query Filters" style={{ mb:2 }}>

        {/* Row 1: Asset / Interval / Date — big pickers */}
        <Grid container spacing={2} sx={{ mb:2.5 }} alignItems="flex-end">
          <Grid item xs={12} sm={3}>
            <Typography sx={{ fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'.1em', color:'#475569', mb:1 }}>Asset</Typography>
            <Select fullWidth value={ticker} onChange={e=>setTicker(e.target.value)}
              sx={{ height:48, fontSize:15, fontWeight:700, borderRadius:'10px',
                '& .MuiOutlinedInput-notchedOutline':{ borderWidth:2 } }}>
              {(assetNames.length?assetNames:[ticker]).map(n=>(
                <MenuItem key={n} value={n} sx={{fontSize:14,fontWeight:600}}>{n}</MenuItem>
              ))}
            </Select>
          </Grid>
          <Grid item xs={12} sm={3}>
            <Typography sx={{ fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'.1em', color:'#475569', mb:1 }}>Interval</Typography>
            <Select fullWidth value={interval} onChange={e=>setInterval(e.target.value)}
              sx={{ height:48, fontSize:15, fontWeight:700, borderRadius:'10px',
                '& .MuiOutlinedInput-notchedOutline':{ borderWidth:2 } }}>
              {(tfValues.length?tfValues:INTERVALS).map(v=>(
                <MenuItem key={v} value={v} sx={{fontSize:14,fontWeight:600}}>{v}</MenuItem>
              ))}
            </Select>
          </Grid>
          <Grid item xs={12} sm={6}>
            <DateRangePicker
              from={fromDate} to={toDate}
              onFromChange={v=>{ setFromDate(v); if(!toDate||(v&&toDate<v))setToDate(v); }}
              onToChange={setToDate}
            />
          </Grid>
        </Grid>

        {/* Row 2: Additional filters */}
        <Box sx={{ p:2, borderRadius:'12px', bgcolor:'#f8fafc', border:'1.5px solid #e2e8f0', mb:2 }}>
          <Typography sx={{ fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'.1em', color:'#94a3b8', mb:1.5 }}>
            <FilterListIcon sx={{ fontSize:12, mr:0.5, verticalAlign:'middle' }} />Additional Filters
          </Typography>
          <Grid container spacing={2} alignItems="flex-end">
            <Grid item xs={6} sm={3}>
              <Typography sx={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', color:'#475569', mb:0.75 }}>Signal Type</Typography>
              <Select fullWidth value={signal} onChange={e=>setSignal(e.target.value)}
                sx={{ height:44, fontSize:13, fontWeight:600, borderRadius:'10px' }}>
                <MenuItem value="" sx={{fontSize:13}}>All signals</MenuItem>
                <MenuItem value="buy" sx={{fontSize:13,color:'#15803d',fontWeight:700}}>Buy only</MenuItem>
                <MenuItem value="sell" sx={{fontSize:13,color:'#dc2626',fontWeight:700}}>Sell only</MenuItem>
              </Select>
            </Grid>
            <Grid item xs={6} sm={3}>
              <Typography sx={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', color:'#475569', mb:0.75 }}>Ruleset Number</Typography>
              <TextField fullWidth placeholder="e.g. UNIV1" value={rulesetNum} onChange={e=>setRulesetNum(e.target.value)}
                sx={{ '& .MuiOutlinedInput-root':{ height:44, borderRadius:'10px', fontSize:13 } }} />
            </Grid>
            <Grid item xs={6} sm={2}>
              <Typography sx={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em', color:'#475569', mb:0.75 }}>Max Results</Typography>
              <Select fullWidth value={limit} onChange={e=>setLimit(e.target.value)}
                sx={{ height:44, fontSize:13, borderRadius:'10px' }}>
                {['100','500','1000','5000'].map(n=>(
                  <MenuItem key={n} value={n} sx={{fontSize:13}}>{n}</MenuItem>
                ))}
              </Select>
            </Grid>
            <Grid item xs={6} sm={4}>
              <Box sx={{ display:'flex', gap:1 }}>
                <Button variant="contained" onClick={()=>void loadWithCache(true)} disabled={loading||!ticker}
                  startIcon={loading?<CircularProgress size={16} color="inherit"/>:<SearchIcon/>}
                  sx={{ flex:1, height:44, borderRadius:'10px', fontSize:13, fontWeight:700 }}>
                  {loading?'Loading…':'Query'}
                </Button>
                <Button variant="outlined" onClick={()=>{setSignal('');setRulesetNum('');setLimit('1000');}}
                  startIcon={<RestartAltIcon/>} sx={{ height:44, borderRadius:'10px', minWidth:44 }} />
                <Button variant="outlined" color="warning" title="Refresh candle_data after Recompute"
                  onClick={async()=>{
                    setRefreshing(true); setRefreshMsg('');
                    try {
                      const res=await fetch(API.backtestRefresh,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticker,chart_interval:interval})});
                      const d=await res.json();
                      setRefreshMsg(d.message||`Updated ${d.updated} rows`);
                      if(d.updated>0)void loadWithCache(true);
                      setTimeout(()=>setRefreshMsg(''),6000);
                    } catch(e){setRefreshMsg('Failed: '+e.message);}
                    finally{setRefreshing(false);}
                  }}
                  disabled={refreshing||!ticker}
                  sx={{ height:44, borderRadius:'10px', fontSize:11, fontWeight:700 }}>
                  {refreshing?'…':'↻'}
                </Button>
              </Box>
              {refreshMsg&&<Typography sx={{fontSize:11,color:'text.secondary',mt:0.5}}>{refreshMsg}</Typography>}
            </Grid>
          </Grid>
        </Box>

        {error && <Alert type="error" style={{mt:1}}>{error}</Alert>}
      </Card>

      {/* ── STAT METRICS ── */}
      {stats && (
        <Box sx={{ display:'flex', gap:1.5, mb:2, flexWrap:'wrap' }}>
          <StatBox label="Total Signals"  value={fmt.num(stats.total_signals)}              color="#1d4ed8" sub={`Showing ${results.length}`} />
          <StatBox label="Buy Signals"    value={fmt.num(stats.buy_signals)}               color="#15803d" />
          <StatBox label="Sell Signals"   value={fmt.num(stats.sell_signals)}              color="#dc2626" />
          <StatBox label="Avg Confidence" value={stats.avg_confidence?.toFixed(1) ?? '—'} color="#7c3aed" />
        </Box>
      )}

      {/* ── RESULTS TABLE ── */}
      <Card title={`Results${results.length ? ` — ${results.length.toLocaleString()} rows` : ''}`}
        subtitle="Timestamps shown in PDT · scroll to see all columns" noPad style={{ mb:2 }}>
        <Box sx={{ maxHeight:480, overflow:'auto' }}>
          <DataTable columns={cols} rows={results} loading={loading} emptyTitle="No results found" emptyIcon="◻" />
        </Box>
      </Card>

      {results.length>0 && <PnLSection results={results} ticker={ticker} interval={interval} />}
      {results.length>0 && <DaySessionSection results={results} />}
      {results.length>0 && <DynamicConfidenceSection results={results} />}
    </Box>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// P&L Section
// ─────────────────────────────────────────────────────────────────────────────
function PnLSection({ results, ticker, interval }) {
  const [horizon,    setHorizon]    = useState('6_candles');
  const [sigFilter,  setSigFilter]  = useState('');
  const [downloading,setDownloading]= useState(false);

  const filtered = sigFilter ? results.filter(r=>r.signal===sigFilter) : results;
  const overall  = calcStats(filtered, horizon);
  const hLabel   = HORIZONS.find(h=>h.key===horizon)?.label;

  const byRule = useMemo(()=>{
    const map = {};
    filtered.forEach(r => {
      const k=r.ruleset_number;
      if(!map[k]) map[k]={name:r.ruleset_name,signal:r.signal,rows:[]};
      map[k].rows.push(r);
    });
    return Object.entries(map)
      .map(([ruleset,{name,signal,rows:rs}])=>({ruleset,name,signal,...calcStats(rs,horizon)}))
      .filter(r=>r&&r.total>0)
      .sort((a,b)=>parseFloat(b.avgReturn)-parseFloat(a.avgReturn));
  },[filtered,horizon]);

  const downloadFullReport = async () => {
    setDownloading(true);
    let all = results;
    try {
      const p = new URLSearchParams({ticker,chart_interval:interval,limit:'10000'});
      const r = await fetch(`${API.backtestResults}?${p}`).then(r=>r.json());
      if(r.status==='success'&&r.data?.results?.length) all=r.data.results;
    } catch(_){}

    const date = new Date().toISOString().split('T')[0];
    const lines = [];
    const csvRow = (...cols) => lines.push(
      cols.map(c => {
        const s = String(c ?? '');
        return s.includes(',') || s.includes('"') || s.includes('\n')
          ? `"${s.replace(/"/g,'""')}"` : s;
      }).join(',')
    );

    // ── HEADER ────────────────────────────────────────────────────
    csvRow('P&L Report', ticker, interval, date);
    csvRow(`Total signals: ${all.length}`, `Buy: ${all.filter(r=>r.signal==='buy').length}`, `Sell: ${all.filter(r=>r.signal==='sell').length}`);
    csvRow('');

    // ── SECTION 1: PERFORMANCE SUMMARY ───────────────────────────
    csvRow('PERFORMANCE SUMMARY');
    for (const f of [
      { label:'ALL',  rows: all },
      { label:'BUY',  rows: all.filter(r=>r.signal==='buy') },
      { label:'SELL', rows: all.filter(r=>r.signal==='sell') },
    ]) {
      csvRow(`${f.label} SIGNALS`);
      csvRow('Horizon','Signals','Win Rate','Avg Return','Avg Win','Avg Loss','Best','Worst','Wins','Losses');
      for (const h of HORIZONS) {
        const s = calcStats(f.rows, h.key);
        if (!s) { csvRow(h.label, 0); continue; }
        csvRow(h.label, s.total, `${s.winRate}%`, `${parseFloat(s.avgReturn)>=0?'+':''}${s.avgReturn}%`,
          s.avgWin  != null ? `+${s.avgWin}%`  : '—',
          s.avgLoss != null ? `${s.avgLoss}%`  : '—',
          `${parseFloat(s.best)>=0?'+':''}${s.best}%`,
          `${parseFloat(s.worst)>=0?'+':''}${s.worst}%`,
          s.wins, s.losses);
      }
      csvRow('');
    }

    // ── SECTION 2: BY RULESET ─────────────────────────────────────
    csvRow('BY RULESET');
    csvRow('Ruleset','Rule Name','Signal','Total Signals',
      ...HORIZONS.map(h=>h.label+' WR'),
      ...HORIZONS.map(h=>h.label+' Avg Return'),
      ...HORIZONS.map(h=>h.label+' Avg Win'),
      ...HORIZONS.map(h=>h.label+' Avg Loss'),
      ...HORIZONS.map(h=>h.label+' Best'),
      ...HORIZONS.map(h=>h.label+' Worst'),
      ...HORIZONS.map(h=>h.label+' Wins'),
      ...HORIZONS.map(h=>h.label+' Losses'),
    );
    const rsMap = {};
    all.forEach(r => {
      const k = `${r.ruleset_number}|${r.signal}`;
      if (!rsMap[k]) rsMap[k] = { ruleset:r.ruleset_number, name:r.ruleset_name||'', signal:r.signal, rows:[] };
      rsMap[k].rows.push(r);
    });
    Object.values(rsMap)
      .sort((a,b) => a.signal.localeCompare(b.signal) || a.ruleset.localeCompare(b.ruleset))
      .forEach(({ ruleset, name, signal, rows: rs }) => {
        const stats = HORIZONS.map(h => calcStats(rs, h.key));
        csvRow(
          ruleset, name, signal.toUpperCase(), rs.length,
          ...stats.map(s => s ? `${s.winRate}%` : '—'),
          ...stats.map(s => s ? `${parseFloat(s.avgReturn)>=0?'+':''}${s.avgReturn}%` : '—'),
          ...stats.map(s => s && s.avgWin  != null ? `+${s.avgWin}%`  : '—'),
          ...stats.map(s => s && s.avgLoss != null ? `${s.avgLoss}%`  : '—'),
          ...stats.map(s => s ? `${parseFloat(s.best)>=0?'+':''}${s.best}%`   : '—'),
          ...stats.map(s => s ? `${parseFloat(s.worst)>=0?'+':''}${s.worst}%` : '—'),
          ...stats.map(s => s ? s.wins   : '—'),
          ...stats.map(s => s ? s.losses : '—'),
        );
      });
    csvRow('');

    // ── SECTION 3: INDIVIDUAL SIGNALS ────────────────────────────
    csvRow('INDIVIDUAL SIGNALS');
    csvRow(
      'Timestamp (UTC)','Signal','Ruleset','Rule Name',
      'Div Type','Div Length','Div Price Chg%',
      'Close','RSI','ADX','DI+','DI-','StochRSI-K',
      'BB Status','BBP','Confidence',
      ...HORIZONS.map(h=>h.label+' Return'),
      ...HORIZONS.map(h=>h.label+' Win?'),
      ...HORIZONS.map(h=>h.label+' Max Gain'),
      ...HORIZONS.map(h=>h.label+' Max Loss'),
    );
    all.forEach(r => {
      const d  = r.candle_data || {};
      const dv = d.divergence_data || {};
      const ad = d.adx_data || {};
      const bb = d.bb_data  || {};
      const fp = d.future_performance_data?.horizons || {};

      const retRows = HORIZONS.map(h => {
        const hd = fp[h.key];
        if (!hd?.available) return { ret:null, win:null, maxG:null, maxL:null };
        const pm = hd.price_movement || {};
        const ret = pm.final_return_percent != null ? parseFloat(pm.final_return_percent) : null;
        const won = ret == null ? null : (r.signal==='buy' ? ret>0 : ret<0);
        return {
          ret,
          win:  won==null ? '—' : won ? 'Win' : 'Loss',
          maxG: pm.max_gain_percent != null ? `+${parseFloat(pm.max_gain_percent).toFixed(2)}%` : '—',
          maxL: pm.max_loss_percent != null ? `${parseFloat(pm.max_loss_percent).toFixed(2)}%`  : '—',
        };
      });

      csvRow(
        r.candle_close_ts?.slice(0,16).replace('T',' ') || '—',
        r.signal?.toUpperCase() || '—',
        r.ruleset_number || '—',
        r.ruleset_name   || '—',
        dv.type          || '—',
        dv.length        != null ? dv.length : '—',
        dv.price_change_percent != null
          ? `${parseFloat(dv.price_change_percent)>=0?'+':''}${parseFloat(dv.price_change_percent).toFixed(2)}%` : '—',
        r.close          != null ? parseFloat(r.close).toFixed(2) : '—',
        d.rsi            != null ? parseFloat(d.rsi).toFixed(2)   : '—',
        ad.adx           != null ? parseFloat(ad.adx).toFixed(2)  : '—',
        ad.dip           != null ? parseFloat(ad.dip).toFixed(2)  : '—',
        ad.din           != null ? parseFloat(ad.din).toFixed(2)  : '—',
        d.srsi_k         != null ? parseFloat(d.srsi_k).toFixed(2): '—',
        bb.candle_status || '—',
        bb.bbp           != null ? parseFloat(bb.bbp).toFixed(3)  : '—',
        r.confidence     || '—',
        ...retRows.map(r2 => r2.ret != null ? `${r2.ret>=0?'+':''}${r2.ret.toFixed(2)}%` : '—'),
        ...retRows.map(r2 => r2.win),
        ...retRows.map(r2 => r2.maxG),
        ...retRows.map(r2 => r2.maxL),
      );
    });

    const blob = new Blob([lines.join('\n')], {type:'text/csv'});
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `PnL_${ticker}_${interval}_${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setDownloading(false);
  };

  return (
    <Card title="P&L Analysis" subtitle={`Signal performance at ${hLabel} horizon`} style={{mb:2}}>

      {/* Controls */}
      <Box sx={{ display:'flex', gap:2, mb:3, flexWrap:'wrap', alignItems:'flex-start' }}>
        <Box>
          <Typography sx={{fontSize:10,fontWeight:800,textTransform:'uppercase',letterSpacing:'.1em',color:'#94a3b8',mb:1}}>Horizon</Typography>
          <HorizonPicker value={horizon} onChange={setHorizon} />
        </Box>
        <Box>
          <Typography sx={{fontSize:10,fontWeight:800,textTransform:'uppercase',letterSpacing:'.1em',color:'#94a3b8',mb:1}}>Signal</Typography>
          <Box sx={{display:'flex',gap:1}}>
            {[{v:'',l:'All'},{v:'buy',l:'Buy'},{v:'sell',l:'Sell'}].map(s=>(
              <Box key={s.v} onClick={()=>setSigFilter(s.v)} sx={{
                px:2,py:1,borderRadius:'10px',cursor:'pointer',fontSize:13,fontWeight:800,
                bgcolor:sigFilter===s.v?(s.v==='buy'?'#15803d':s.v==='sell'?'#dc2626':'#0f172a'):'#f8fafc',
                color:sigFilter===s.v?'#fff':'#64748b',
                border:`2px solid ${sigFilter===s.v?(s.v==='buy'?'#15803d':s.v==='sell'?'#dc2626':'#0f172a'):'#e2e8f0'}`,
                transition:'all .15s',
              }}>{s.l}</Box>
            ))}
          </Box>
        </Box>
        <Box sx={{ml:'auto',alignSelf:'flex-end'}}>
          <Box onClick={downloading?undefined:downloadFullReport} sx={{
            px:2.5,py:1,borderRadius:'10px',cursor:downloading?'default':'pointer',fontSize:12,fontWeight:700,
            bgcolor:'#0f172a',color:'#fff',display:'flex',alignItems:'center',gap:1,
            '&:hover':{bgcolor:'#1e293b'},userSelect:'none',opacity:downloading?0.7:1,
          }}>{downloading?'⏳ Fetching…':'↓ Download P&L Report'}</Box>
        </Box>
      </Box>

      {overall ? (
        <>
          {/* Stats */}
          <Box sx={{display:'flex',gap:1.5,flexWrap:'wrap',mb:3}}>
            {[
              {l:'Signals',    v:overall.total,                                                    c:'#1d4ed8'},
              {l:'Win Rate',   v:`${overall.winRate}%`,                                            c:parseFloat(overall.winRate)>=50?'#15803d':'#dc2626'},
              {l:'Avg Return', v:`${parseFloat(overall.avgReturn)>=0?'+':''}${overall.avgReturn}%`,c:parseFloat(overall.avgReturn)>=0?'#15803d':'#dc2626'},
              {l:'Avg Win',    v:overall.avgWin!=null?`+${overall.avgWin}%`:'—',                   c:'#15803d'},
              {l:'Avg Loss',   v:overall.avgLoss!=null?`${overall.avgLoss}%`:'—',                 c:'#dc2626'},
              {l:'Best',       v:`${parseFloat(overall.best)>=0?'+':''}${overall.best}%`,         c:'#15803d'},
              {l:'Worst',      v:`${parseFloat(overall.worst)>=0?'+':''}${overall.worst}%`,       c:'#dc2626'},
            ].map(m=><StatBox key={m.l} label={m.l} value={m.v} color={m.c}/>)}
          </Box>

          {/* By-Ruleset table */}
          <SectionLabel icon="📊">By Ruleset — sorted by avg return at {hLabel}</SectionLabel>
          <Box sx={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
              <thead>
                <tr style={{background:'#f8fafc'}}>
                  {['Ruleset','Signal','Count','Win Rate','Avg Return','Avg Win','Avg Loss','Best','Worst'].map(h=>(
                    <th key={h} style={{padding:'8px 12px',textAlign:'left',fontWeight:800,fontSize:10,textTransform:'uppercase',letterSpacing:'.07em',color:'#64748b',borderBottom:'2px solid #e2e8f0',whiteSpace:'nowrap'}}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {byRule.map((r,i)=>{
                  const wr=parseFloat(r.winRate),ar=parseFloat(r.avgReturn);
                  const aw=r.avgWin?parseFloat(r.avgWin):null;
                  const al=r.avgLoss?parseFloat(r.avgLoss):null;
                  return (
                    <tr key={r.ruleset} style={{background:i%2===0?'#fff':'#f8fafc',borderBottom:'1px solid #f1f5f9'}}>
                      <td style={{padding:'9px 12px',fontFamily:MONO,fontWeight:800,color:'#1d4ed8',fontSize:12}}>{r.ruleset}</td>
                      <td style={{padding:'9px 12px'}}>
                        <Box sx={{display:'inline-block',px:1,py:0.25,borderRadius:'6px',fontSize:10,fontWeight:800,bgcolor:r.signal==='buy'?'#f0fdf4':'#fef2f2',color:r.signal==='buy'?'#15803d':'#dc2626'}}>{r.signal?.toUpperCase()}</Box>
                      </td>
                      <td style={{padding:'9px 12px',fontFamily:MONO}}>{r.total}</td>
                      <td style={{padding:'9px 12px',fontFamily:MONO,fontWeight:800,color:WR_COLOR(wr)}}>{r.winRate}%</td>
                      <td style={{padding:'9px 12px',fontFamily:MONO,fontWeight:800,color:RET_COLOR(ar)}}>{ar>=0?'+':''}{r.avgReturn}%</td>
                      <td style={{padding:'9px 12px',fontFamily:MONO,color:'#15803d'}}>{aw!=null?`${aw>=0?'+':''}${r.avgWin}%`:'—'}</td>
                      <td style={{padding:'9px 12px',fontFamily:MONO,color:'#dc2626'}}>{al!=null?`${al>=0?'+':''}${r.avgLoss}%`:'—'}</td>
                      <td style={{padding:'9px 12px',fontFamily:MONO,color:'#15803d'}}>{parseFloat(r.best)>=0?'+':''}{r.best}%</td>
                      <td style={{padding:'9px 12px',fontFamily:MONO,color:'#dc2626'}}>{parseFloat(r.worst)>=0?'+':''}{r.worst}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Box>
        </>
      ) : (
        <Typography color="text.secondary" sx={{fontSize:13,py:2}}>No future performance data available. Re-run backtest after recompute completes.</Typography>
      )}
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Day + Session + Dynamic Confidence Section
// ─────────────────────────────────────────────────────────────────────────────
function DaySessionSection({ results }) {
  const [horizon,    setHorizon]    = useState('24_candles');
  const [sessionOn,  setSessionOn]  = useState({ asia:false, london:false, ny:false });

  const [expandDay,  setExpandDay]  = useState(null);
  const [downloading,setDownloading]= useState(false);

  // filtered results — session only (dynamic score lives in its own card)
  const filteredResults = useMemo(() => {
    const active = Object.keys(sessionOn).filter(k=>sessionOn[k]);
    return results.filter(r => {
      if(active.length>0) return active.some(sk=>inSession(r.candle_close_ts,sk));
      return true;
    });
  }, [results, sessionOn]);

  // UTC hour stats
  const hourData = useMemo(()=>Array.from({length:24},(_,h)=>{
    const b=results.filter(r=>r.signal==='buy'  && getUtcHour(r.candle_close_ts)===h);
    const s=results.filter(r=>r.signal==='sell' && getUtcHour(r.candle_close_ts)===h);
    return {h, buyStats:calcStats(b,horizon), sellStats:calcStats(s,horizon), bc:b.length, sc:s.length};
  }),[results,horizon]);

  // Day-WR map from filtered
  const dayWrMap = useMemo(()=>{
    const map={};
    DOW_LABELS.forEach((label,idx)=>{
      ['buy','sell'].forEach(sig=>{
        const rows=filteredResults.filter(r=>getDayIdx(r.candle_close_ts)===idx&&r.signal===sig);
        const st=calcStats(rows,horizon);
        map[`${label}|${sig}`]=st?parseFloat(st.winRate):0;
      });
    });
    return map;
  },[filteredResults,horizon]);

  const dayData = DOW_LABELS.map((label,idx)=>{
    const dayRows  = filteredResults.filter(r=>getDayIdx(r.candle_close_ts)===idx);
    const buyRows  = dayRows.filter(r=>r.signal==='buy');
    const sellRows = dayRows.filter(r=>r.signal==='sell');
    const bs=calcStats(buyRows,horizon); const ss=calcStats(sellRows,horizon);
    const buyWR=bs?parseFloat(bs.winRate):0; const sellWR=ss?parseFloat(ss.winRate):0;
    const buyBonus  = buyRows.length<3?0:(buyWR>=75?20:buyWR>=60?10:buyWR>=50?0:buyWR>=40?-10:-20);
    const sellBonus = sellRows.length<3?0:(sellWR>=75?20:sellWR>=60?10:sellWR>=50?0:sellWR>=40?-10:-20);
    const rulesetMap={};
    dayRows.forEach(r=>{
      const k=`${r.ruleset_number}|${r.signal}`;
      if(!rulesetMap[k]) rulesetMap[k]={ruleset:r.ruleset_number,signal:r.signal,rows:[]};
      rulesetMap[k].rows.push(r);
    });
    const rulesets=Object.values(rulesetMap).map(v=>({ruleset:v.ruleset,signal:v.signal,...calcStats(v.rows,horizon)})).filter(v=>v&&v.total>0).sort((a,b)=>parseFloat(b.winRate)-parseFloat(a.winRate));
    return {label,idx,dayRows,buyRows,sellRows,bs,ss,buyWR,sellWR,buyBonus,sellBonus,rulesets,total:dayRows.length};
  });

  const bestBuyDays  = [...dayData].filter(d=>d.buyRows.length>=3).sort((a,b)=>b.buyWR-a.buyWR).slice(0,3).map(d=>d.label);
  const bestSellDays = [...dayData].filter(d=>d.sellRows.length>=3).sort((a,b)=>b.sellWR-a.sellWR).slice(0,3).map(d=>d.label);
  const activeSessions = Object.keys(sessionOn).filter(k=>sessionOn[k]);
  const hLabel = HORIZONS.find(h=>h.key===horizon)?.label;

  const downloadWeekReport = () => {
    setDownloading(true);
    const rows = filteredResults;
    const date = new Date().toISOString().split('T')[0];
    const lines = [];
    const csvRow = (...cols) => lines.push(
      cols.map(c => { const s = String(c??''); return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g,'""')}"` : s; }).join(',')
    );

    csvRow('Day-of-Week & Session Report', `Filtered: ${rows.length} signals`, date);
    csvRow('');

    // ── SESSION PERFORMANCE ──────────────────────────────────────
    csvRow('SESSION PERFORMANCE');
    csvRow('Session', 'UTC Range', 'Signal', 'Count', ...HORIZONS.map(h=>h.label+' WR'), ...HORIZONS.map(h=>h.label+' Avg'), ...HORIZONS.map(h=>h.label+' Wins'), ...HORIZONS.map(h=>h.label+' Losses'));
    Object.entries(SESSION_DEF).forEach(([key, sess]) => {
      ['buy','sell'].forEach(sig => {
        const sRows = rows.filter(r => r.signal===sig && inSession(r.candle_close_ts, key));
        const stats = HORIZONS.map(h => calcStats(sRows, h.key));
        csvRow(
          sess.label, sess.range, sig.toUpperCase(), sRows.length,
          ...stats.map(s => s ? s.winRate+'%' : '—'),
          ...stats.map(s => s ? (parseFloat(s.avgReturn)>=0?'+':'')+s.avgReturn+'%' : '—'),
          ...stats.map(s => s ? s.wins : '—'),
          ...stats.map(s => s ? s.losses : '—'),
        );
      });
    });
    csvRow('');

    // ── DAY OF WEEK PERFORMANCE ──────────────────────────────────
    csvRow('DAY-OF-WEEK PERFORMANCE');
    csvRow('Day', 'Signal', 'Count', ...HORIZONS.map(h=>h.label+' WR'), ...HORIZONS.map(h=>h.label+' Avg Return'), ...HORIZONS.map(h=>h.label+' Best'), ...HORIZONS.map(h=>h.label+' Worst'), 'Day Bonus Pts');
    DOW_LABELS.forEach((label, idx) => {
      ['buy','sell'].forEach(sig => {
        const dRows = rows.filter(r => getDayIdx(r.candle_close_ts)===idx && r.signal===sig);
        if (!dRows.length) return;
        const stats = HORIZONS.map(h => calcStats(dRows, h.key));
        const wr24 = stats[3] ? parseFloat(stats[3].winRate) : 0;
        const bonus = dRows.length < 3 ? 0 : wr24>=75?20:wr24>=60?10:wr24>=50?0:wr24>=40?-10:-20;
        csvRow(
          label, sig.toUpperCase(), dRows.length,
          ...stats.map(s => s ? s.winRate+'%' : '—'),
          ...stats.map(s => s ? (parseFloat(s.avgReturn)>=0?'+':'')+s.avgReturn+'%' : '—'),
          ...stats.map(s => s ? (parseFloat(s.best)>=0?'+':'')+s.best+'%' : '—'),
          ...stats.map(s => s ? (parseFloat(s.worst)>=0?'+':'')+s.worst+'%' : '—'),
          bonus>0?'+'+bonus:bonus,
        );
      });
    });
    csvRow('');

    // ── INDIVIDUAL SIGNALS ───────────────────────────────────────
    csvRow('INDIVIDUAL SIGNALS');
    csvRow('Timestamp','Day','UTC Hour','Session','Signal','Ruleset','Confidence','Close', ...HORIZONS.map(h=>h.label+' Return'));
    rows.forEach(r => {
      const dayIdx = getDayIdx(r.candle_close_ts);
      const dayLabel = dayIdx>=0 ? DOW_LABELS[dayIdx] : '—';
      const hour = getUtcHour(r.candle_close_ts);
      const session = Object.entries(SESSION_DEF).find(([,s])=>s.hours.includes(hour))?.[1]?.label || 'Off-session';
      csvRow(
        r.candle_close_ts?.slice(0,16).replace('T',' '),
        dayLabel, hour+'h', session,
        r.signal?.toUpperCase(), r.ruleset_number, r.confidence,
        r.close ? '$'+parseFloat(r.close).toFixed(2) : '—',
        ...HORIZONS.map(h => {
          const hd = r.candle_data?.future_performance_data?.horizons?.[h.key];
          if (!hd?.available) return '—';
          const v = hd.price_movement?.final_return_percent;
          return v!=null ? (parseFloat(v)>=0?'+':'')+parseFloat(v).toFixed(2)+'%' : '—';
        }),
      );
    });

    const blob = new Blob([lines.join('\n')], {type:'text/csv'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `DaySession_Report_${date}.csv`; a.click();
    URL.revokeObjectURL(url);
    setDownloading(false);
  };

  return (
    <Card title="Day-of-Week · Session Analysis"
      subtitle={`Showing ${filteredResults.length} / ${results.length} signals after session filter`}>

      {/* ── Horizon picker + Download ── */}
      <Box sx={{display:'flex',justifyContent:'space-between',alignItems:'flex-end',mb:3,flexWrap:'wrap',gap:2}}>
        <Box>
          <Typography sx={{fontSize:10,fontWeight:800,textTransform:'uppercase',letterSpacing:'.1em',color:'#94a3b8',mb:1}}>Horizon</Typography>
          <HorizonPicker value={horizon} onChange={setHorizon} />
        </Box>
        <Box onClick={downloading?undefined:downloadWeekReport} sx={{
          px:2.5,py:1,borderRadius:'10px',cursor:downloading?'default':'pointer',fontSize:12,fontWeight:700,
          bgcolor:'#0f172a',color:'#fff',display:'flex',alignItems:'center',gap:1,whiteSpace:'nowrap',
          '&:hover':{bgcolor:'#1e293b'},userSelect:'none',opacity:downloading?0.7:1,
        }}>
          {downloading ? '⏳ Building…' : '↓ Download Week & Session Report'}
        </Box>
      </Box>

      {/* ── Filter bar ── */}
      <Box sx={{p:2.5,borderRadius:'14px',bgcolor:'#f8fafc',border:'1.5px solid #e2e8f0',mb:3}}>
        <Box sx={{display:'flex',gap:3,flexWrap:'wrap',alignItems:'flex-start'}}>

          {/* Session filters */}
          <Box>
            <Typography sx={{fontSize:10,fontWeight:800,textTransform:'uppercase',letterSpacing:'.1em',color:'#64748b',mb:1.25}}>🕐 Session Filter</Typography>
            <Box sx={{display:'flex',gap:1.25,flexWrap:'wrap'}}>
              {Object.entries(SESSION_DEF).map(([key,sess])=>{
                const active=sessionOn[key];
                const bRows=filteredResults.filter(r=>r.signal==='buy'  && inSession(r.candle_close_ts,key));
                const sRows=filteredResults.filter(r=>r.signal==='sell' && inSession(r.candle_close_ts,key));
                const bs=calcStats(bRows,horizon); const ss=calcStats(sRows,horizon);
                return (
                  <Box key={key} onClick={()=>setSessionOn(prev=>({...prev,[key]:!prev[key]}))} sx={{
                    px:2,py:1.25,borderRadius:'12px',cursor:'pointer',transition:'all .15s',
                    bgcolor:active?sess.bg:'#fff',
                    border:`2px solid ${active?sess.color:sess.border}`,
                    boxShadow:active?`0 0 0 1px ${sess.border}`:'none',
                    minWidth:180,
                  }}>
                    <Box sx={{display:'flex',justifyContent:'space-between',alignItems:'center',mb:0.5}}>
                      <Typography sx={{fontSize:13,fontWeight:800,color:active?sess.color:'#475569'}}>
                        {active&&'✓ '}{sess.label}
                      </Typography>
                      <Typography sx={{fontSize:10,color:'#94a3b8',fontFamily:MONO}}>{sess.range}</Typography>
                    </Box>
                    {active ? (
                      <Box>
                        <Typography sx={{fontSize:11,color:sess.color}}>
                          BUY: <b>{bRows.length}</b> · WR <b>{bs?`${bs.winRate}%`:'—'}</b>
                        </Typography>
                        <Typography sx={{fontSize:11,color:sess.color}}>
                          SELL: <b>{sRows.length}</b> · WR <b>{ss?`${ss.winRate}%`:'—'}</b>
                        </Typography>
                      </Box>
                    ) : (
                      <Typography sx={{fontSize:10,color:'#94a3b8'}}>Click to filter by session</Typography>
                    )}
                  </Box>
                );
              })}
            </Box>
            {activeSessions.length>0&&(
              <Box onClick={()=>setSessionOn({asia:false,london:false,ny:false})}
                sx={{mt:1,display:'inline-flex',px:1.5,py:0.5,borderRadius:'8px',bgcolor:'#fee2e2',color:'#dc2626',
                  border:'1px solid #fca5a5',fontSize:11,fontWeight:700,cursor:'pointer'}}>
                ✕ Clear sessions
              </Box>
            )}
          </Box>

  

          <Box sx={{ml:'auto',alignSelf:'flex-start'}}>
            <Typography sx={{fontSize:10,fontWeight:700,color:'#94a3b8',mb:0.5,textAlign:'right'}}>Showing</Typography>
            <Typography sx={{fontSize:22,fontWeight:800,color:'#1d4ed8',fontFamily:MONO}}>{filteredResults.length}</Typography>
            <Typography sx={{fontSize:10,color:'#94a3b8'}}>of {results.length} signals</Typography>
          </Box>
        </Box>
      </Box>

      {/* ── UTC Session stat boxes (dynamic — show when sessions active OR always) ── */}
      <SectionLabel icon="🌐">Session Performance at {hLabel}</SectionLabel>
      <Box sx={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:1.5,mb:3}}>
        {Object.entries(SESSION_DEF).map(([key,sess])=>{
          const bRows=filteredResults.filter(r=>r.signal==='buy'  && inSession(r.candle_close_ts,key));
          const sRows=filteredResults.filter(r=>r.signal==='sell' && inSession(r.candle_close_ts,key));
          const bs=calcStats(bRows,horizon); const ss=calcStats(sRows,horizon);
          const buyWR=bs?parseFloat(bs.winRate):0; const sellWR=ss?parseFloat(ss.winRate):0;
          return (
            <Box key={key} sx={{p:2,borderRadius:'14px',bgcolor:sess.bg,border:`2px solid ${sess.border}`}}>
              <Box sx={{display:'flex',justifyContent:'space-between',mb:1.5}}>
                <Typography sx={{fontSize:14,fontWeight:800,color:sess.color}}>{sess.label}</Typography>
                <Typography sx={{fontSize:11,color:sess.color,fontFamily:MONO,bgcolor:'rgba(255,255,255,0.6)',px:1,py:0.2,borderRadius:'6px'}}>{sess.range}</Typography>
              </Box>
              <Box sx={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:1}}>
                <Box sx={{p:1.25,borderRadius:'10px',bgcolor:'rgba(255,255,255,0.7)'}}>
                  <Typography sx={{fontSize:9,fontWeight:800,textTransform:'uppercase',letterSpacing:'.08em',color:'#15803d',mb:0.5}}>BUY</Typography>
                  <Typography sx={{fontSize:18,fontWeight:800,color:WR_COLOR(buyWR),fontFamily:MONO}}>{bRows.length>0?`${buyWR.toFixed(0)}%`:'—'}</Typography>
                  <Typography sx={{fontSize:10,color:'#64748b'}}>n={bRows.length} · avg {bs?`${parseFloat(bs.avgReturn)>=0?'+':''}${bs.avgReturn}%`:'—'}</Typography>
                </Box>
                <Box sx={{p:1.25,borderRadius:'10px',bgcolor:'rgba(255,255,255,0.7)'}}>
                  <Typography sx={{fontSize:9,fontWeight:800,textTransform:'uppercase',letterSpacing:'.08em',color:'#dc2626',mb:0.5}}>SELL</Typography>
                  <Typography sx={{fontSize:18,fontWeight:800,color:WR_COLOR(sellWR),fontFamily:MONO}}>{sRows.length>0?`${sellWR.toFixed(0)}%`:'—'}</Typography>
                  <Typography sx={{fontSize:10,color:'#64748b'}}>n={sRows.length} · avg {ss?`${parseFloat(ss.avgReturn)>=0?'+':''}${ss.avgReturn}%`:'—'}</Typography>
                </Box>
              </Box>
            </Box>
          );
        })}
      </Box>

      {/* ── Day of week grid ── */}
      <SectionLabel icon="📅">Day-of-Week Performance at {hLabel}</SectionLabel>

      {/* Best/worst summary */}
      <Box sx={{display:'flex',gap:1.5,mb:2,flexWrap:'wrap'}}>
        <Box sx={{flex:1,minWidth:180,p:1.5,borderRadius:'12px',bgcolor:'#f0fdf4',border:'1.5px solid #86efac'}}>
          <Typography sx={{fontSize:10,fontWeight:800,textTransform:'uppercase',color:'#15803d',mb:0.5}}>⭐ Best BUY days</Typography>
          <Typography sx={{fontSize:16,fontWeight:800,color:'#15803d',fontFamily:MONO}}>{bestBuyDays.join(' · ')}</Typography>
          <Typography sx={{fontSize:10,color:'#64748b',mt:0.3}}>+20 pts day bonus applied</Typography>
        </Box>
        <Box sx={{flex:1,minWidth:180,p:1.5,borderRadius:'12px',bgcolor:'#fef2f2',border:'1.5px solid #fca5a5'}}>
          <Typography sx={{fontSize:10,fontWeight:800,textTransform:'uppercase',color:'#dc2626',mb:0.5}}>⭐ Best SELL days</Typography>
          <Typography sx={{fontSize:16,fontWeight:800,color:'#dc2626',fontFamily:MONO}}>{bestSellDays.join(' · ')}</Typography>
          <Typography sx={{fontSize:10,color:'#64748b',mt:0.3}}>+20 pts day bonus applied</Typography>
        </Box>
        <Box sx={{flex:1,minWidth:220,p:1.5,borderRadius:'12px',bgcolor:'#eff6ff',border:'1.5px solid #93c5fd'}}>
          <Typography sx={{fontSize:10,fontWeight:800,textTransform:'uppercase',color:'#1d4ed8',mb:0.5}}>📐 Scoring logic</Typography>
          <Typography sx={{fontSize:10,color:'#1e40af',lineHeight:1.6}}>
            ≥75%WR →+20 · 60–75%→+10 · 50–60%→0 · 40–50%→−10 · &lt;40%→−20<br/>
            Wrong-day winner softened to −5 pts
          </Typography>
        </Box>
      </Box>

      {/* Day cards */}
      <Box sx={{display:'grid',gridTemplateColumns:'repeat(7,1fr)',gap:1,mb:2}}>
        {dayData.map(d=>{
          const isExp=expandDay===d.label;
          const buyBL  = d.buyBonus>0?`+${d.buyBonus}`:d.buyBonus===0?'±0':`${d.buyBonus}`;
          const sellBL = d.sellBonus>0?`+${d.sellBonus}`:d.sellBonus===0?'±0':`${d.sellBonus}`;
          const buyBC  = d.buyBonus>0?'#15803d':d.buyBonus<0?'#dc2626':'#94a3b8';
          const sellBC = d.sellBonus>0?'#15803d':d.sellBonus<0?'#dc2626':'#94a3b8';
          return (
            <Box key={d.label} onClick={()=>setExpandDay(isExp?null:d.label)} sx={{
              border:`2px solid ${isExp?'#1d4ed8':'#e2e8f0'}`,borderRadius:'14px',p:1.5,
              cursor:'pointer',bgcolor:isExp?'#eff6ff':'#fff',transition:'all .2s',
              '&:hover':{borderColor:'#93c5fd',bgcolor:'#f8fafc'},
            }}>
              <Box sx={{display:'flex',justifyContent:'space-between',mb:1}}>
                <Typography sx={{fontSize:15,fontWeight:900,color:'#0f172a'}}>{d.label}</Typography>
                <Box sx={{px:0.75,py:0.2,borderRadius:'6px',bgcolor:'#f1f5f9'}}>
                  <Typography sx={{fontSize:9,fontFamily:MONO,color:'#64748b'}}>{d.total}</Typography>
                </Box>
              </Box>
              <Box sx={{mb:0.75}}>
                <Typography sx={{fontSize:8,fontWeight:800,textTransform:'uppercase',letterSpacing:'.06em',color:'#15803d',mb:0.3}}>BUY</Typography>
                <WinBar wr={d.buyWR} n={d.buyRows.length}/>
                <Box sx={{display:'flex',justifyContent:'space-between',mt:0.4}}>
                  <Typography sx={{fontSize:9,color:'#64748b'}}>avg {d.bs?`${parseFloat(d.bs.avgReturn)>=0?'+':''}${d.bs.avgReturn}%`:'—'}</Typography>
                  <Typography sx={{fontSize:10,fontWeight:800,color:buyBC,fontFamily:MONO}}>{buyBL}</Typography>
                </Box>
              </Box>
              <Box sx={{borderTop:'1px dashed #e2e8f0',my:0.75}}/>
              <Box>
                <Typography sx={{fontSize:8,fontWeight:800,textTransform:'uppercase',letterSpacing:'.06em',color:'#dc2626',mb:0.3}}>SELL</Typography>
                <WinBar wr={d.sellWR} n={d.sellRows.length}/>
                <Box sx={{display:'flex',justifyContent:'space-between',mt:0.4}}>
                  <Typography sx={{fontSize:9,color:'#64748b'}}>avg {d.ss?`${parseFloat(d.ss.avgReturn)>=0?'+':''}${d.ss.avgReturn}%`:'—'}</Typography>
                  <Typography sx={{fontSize:10,fontWeight:800,color:sellBC,fontFamily:MONO}}>{sellBL}</Typography>
                </Box>
              </Box>
            </Box>
          );
        })}
      </Box>
      <Typography sx={{fontSize:11,color:'#94a3b8',textAlign:'center',mb:2}}>Click a day card to see full signal breakdown with dynamic scores</Typography>

      {/* Expanded day */}
      {expandDay!==null&&(()=>{
        const d=dayData.find(x=>x.label===expandDay); if(!d)return null;
        const sigRows=d.dayRows.map(r=>{
          const facs=calcF1F5(r);
          const dayBonus=calcDayBonus(r,dayWrMap);
          const dynScore=calcDynScore(r,dayBonus);
          const tier=getTier(dynScore);
          const ret=getReturn(r,horizon);
          const won=r.signal==='buy'?(ret!=null&&ret>0):(ret!=null&&ret<0);
          const baseWR=dayWrMap[`${d.label}|${r.signal}`]??0;
          const baseBonus=baseWR>=75?20:baseWR>=60?10:baseWR>=50?0:baseWR>=40?-10:-20;
          const wrongDayWinner=baseBonus<0&&won;
          return {...r,...facs,dayBonus,dynScore,tier,ret,won,wrongDayWinner};
        }).sort((a,b)=>b.dynScore-a.dynScore);

        return (
          <Box sx={{mt:1,p:2.5,borderRadius:'16px',bgcolor:'#f8fafc',border:'1.5px solid #e2e8f0'}}>
            <Typography sx={{fontSize:14,fontWeight:800,color:'#0f172a',mb:2}}>
              {expandDay} — {d.total} signals · {hLabel} horizon
            </Typography>

            {/* By Ruleset table */}
            <SectionLabel icon="📊">By Ruleset</SectionLabel>
            <Box sx={{overflowX:'auto',mb:3}}>
              <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
                <thead>
                  <tr style={{background:'#f1f5f9'}}>
                    {['Ruleset','Signal','n','Win Rate','Avg Return','Avg Win','Avg Loss','Best','Worst'].map(h=>(
                      <th key={h} style={{padding:'7px 10px',textAlign:'left',fontWeight:800,color:'#64748b',fontSize:10,textTransform:'uppercase',letterSpacing:'.06em',borderBottom:'2px solid #e2e8f0',whiteSpace:'nowrap'}}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.rulesets.map((r,i)=>{
                    const wr=parseFloat(r.winRate),ar=parseFloat(r.avgReturn);
                    return (
                      <tr key={`${r.ruleset}|${r.signal}`} style={{background:i%2===0?'#fff':'#f8fafc',borderBottom:'1px solid #f1f5f9'}}>
                        <td style={{padding:'7px 10px',fontFamily:MONO,fontWeight:800,color:'#1d4ed8'}}>{r.ruleset}</td>
                        <td style={{padding:'7px 10px'}}>
                          <Box sx={{display:'inline-block',px:0.875,py:0.2,borderRadius:'6px',fontSize:10,fontWeight:800,bgcolor:r.signal==='buy'?'#f0fdf4':'#fef2f2',color:r.signal==='buy'?'#15803d':'#dc2626'}}>{r.signal?.toUpperCase()}</Box>
                        </td>
                        <td style={{padding:'7px 10px',fontFamily:MONO}}>{r.total}</td>
                        <td style={{padding:'7px 10px',fontFamily:MONO,fontWeight:800,color:WR_COLOR(wr)}}>{r.winRate}%</td>
                        <td style={{padding:'7px 10px',fontFamily:MONO,fontWeight:800,color:RET_COLOR(ar)}}>{ar>=0?'+':''}{r.avgReturn}%</td>
                        <td style={{padding:'7px 10px',fontFamily:MONO,color:'#15803d'}}>{r.avgWin!=null?`+${r.avgWin}%`:'—'}</td>
                        <td style={{padding:'7px 10px',fontFamily:MONO,color:'#dc2626'}}>{r.avgLoss!=null?`${r.avgLoss}%`:'—'}</td>
                        <td style={{padding:'7px 10px',fontFamily:MONO,color:'#15803d'}}>{parseFloat(r.best)>=0?'+':''}{r.best}%</td>
                        <td style={{padding:'7px 10px',fontFamily:MONO,color:'#dc2626'}}>{parseFloat(r.worst)>=0?'+':''}{r.worst}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Box>

            {/* Individual signals with dynamic score */}
            <SectionLabel icon="⚡">Individual Signals — Dynamic Score (highest first)</SectionLabel>
            <Box sx={{overflowX:'auto'}}>
              <table style={{width:'100%',borderCollapse:'collapse',fontSize:11}}>
                <thead>
                  <tr style={{background:'#f1f5f9'}}>
                    {['Time','Sig','Ruleset','Base','F1','F2','F3','F4','F5','Day Bonus','Dyn Score','Tier','Return','Result'].map(h=>(
                      <th key={h} style={{padding:'6px 9px',textAlign:'left',fontWeight:800,color:'#64748b',fontSize:9,textTransform:'uppercase',letterSpacing:'.06em',borderBottom:'2px solid #e2e8f0',whiteSpace:'nowrap'}}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sigRows.map((r,i)=>{
                    const tm=TIER_META[r.tier];
                    const retStr=r.ret!=null?`${r.ret>=0?'+':''}${r.ret.toFixed(2)}%`:'—';
                    const retColor=r.ret==null?'#64748b':r.won?'#15803d':'#dc2626';
                    const resultLabel=r.ret==null?'—':r.wrongDayWinner?'✓ Wrong-day win':r.won?'✓ Win':'✗ Loss';
                    const resultColor=r.wrongDayWinner?'#0369a1':r.won?'#15803d':'#dc2626';
                    const dbLabel=r.dayBonus>0?`+${r.dayBonus}`:r.dayBonus===0?'0':`${r.dayBonus}`;
                    const dbColor=r.dayBonus>0?'#15803d':r.dayBonus<0?'#dc2626':'#94a3b8';
                    const fColor=(v)=>v>0?'#15803d':v<0?'#dc2626':'#94a3b8';
                    return (
                      <tr key={r.id||i} style={{background:r.wrongDayWinner?'#eff6ff':i%2===0?'#fff':'#f8fafc',borderBottom:'1px solid #f1f5f9'}}>
                        <td style={{padding:'6px 9px',fontFamily:MONO,fontSize:10,color:'#64748b',whiteSpace:'nowrap'}}>{r.candle_close_ts?.slice(0,16).replace('T',' ')}</td>
                        <td style={{padding:'6px 9px'}}>
                          <Box sx={{display:'inline-block',px:0.75,py:0.15,borderRadius:'5px',fontSize:9,fontWeight:800,bgcolor:r.signal==='buy'?'#f0fdf4':'#fef2f2',color:r.signal==='buy'?'#15803d':'#dc2626'}}>{r.signal?.toUpperCase()}</Box>
                        </td>
                        <td style={{padding:'6px 9px',fontFamily:MONO,fontWeight:700,color:'#1d4ed8',fontSize:10}}>{r.ruleset_number}</td>
                        <td style={{padding:'6px 9px',fontFamily:MONO}}>{r.confidence}</td>
                        <td style={{padding:'6px 9px',fontFamily:MONO,color:fColor(r.f1)}}>{r.f1>0?`+${r.f1}`:r.f1}</td>
                        <td style={{padding:'6px 9px',fontFamily:MONO,color:fColor(r.f2)}}>{r.f2>0?`+${r.f2}`:r.f2}</td>
                        <td style={{padding:'6px 9px',fontFamily:MONO,color:fColor(r.f3)}}>{r.f3>0?`+${r.f3}`:r.f3}</td>
                        <td style={{padding:'6px 9px',fontFamily:MONO,color:fColor(r.f4)}}>{r.f4>0?`+${r.f4}`:r.f4}</td>
                        <td style={{padding:'6px 9px',fontFamily:MONO,color:fColor(r.f5)}}>{r.f5>0?`+${r.f5}`:r.f5}</td>
                        <td style={{padding:'6px 9px',fontFamily:MONO,fontWeight:800,color:dbColor}}>{dbLabel}</td>
                        <td style={{padding:'6px 9px'}}>
                          <TierBadge score={r.dynScore}/>
                        </td>
                        <td style={{padding:'6px 9px'}}>
                          <Box sx={{display:'inline-flex',alignItems:'center',px:0.75,py:0.2,borderRadius:'6px',bgcolor:tm.bg,border:`1px solid ${tm.border}`}}>
                            <Typography sx={{fontFamily:MONO,fontSize:11,fontWeight:900,color:tm.color}}>{r.tier}</Typography>
                          </Box>
                        </td>
                        <td style={{padding:'6px 9px',fontFamily:MONO,fontWeight:700,color:retColor}}>{retStr}</td>
                        <td style={{padding:'6px 9px',fontSize:10,fontWeight:700,color:resultColor,whiteSpace:'nowrap'}}>{resultLabel}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Box>
          </Box>
        );
      })()}

      {/* ── Factor reference ── */}
      <Box sx={{mt:3}}>
        <SectionLabel icon="🧮">Dynamic Score Factors (F1–F5)</SectionLabel>
        <Box sx={{display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:1.25}}>
          {[
            {code:'F1',title:'RSI Depth',         buy:'<20→+30\n20–25→+20\n25–30→+5',       sell:'>82→+30\n78–82→+20\n72–78→+5\n65–72→−10'},
            {code:'F2',title:'ADX Strength',       buy:'≥55→+30\n40–55→+20\n30–40→+10',      sell:'same as buy'},
            {code:'F3',title:'Price Chg Depth',    buy:'|>10%|→+30\n|5–10%|→+20\n|2–5%|→+10\n|0.5–1%|→−15', sell:'same as buy'},
            {code:'F4',title:'StochRSI-K',         buy:'<5→+20\n5–10→+10',                   sell:'>95→+20\n90–95→+10'},
            {code:'F5',title:'BB Position (BBP)',  buy:'<−0.15→+20\n<−0.05→+10',             sell:'>1.15→+20\n>1.05→+10'},
          ].map(f=>(
            <Box key={f.code} sx={{p:1.5,borderRadius:'12px',bgcolor:'#fff',border:'1.5px solid #e2e8f0'}}>
              <Box sx={{display:'flex',alignItems:'center',gap:0.75,mb:0.75}}>
                <Box sx={{width:22,height:22,borderRadius:'50%',bgcolor:'#0f172a',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                  <Typography sx={{fontSize:9,fontWeight:900,color:'#fff'}}>{f.code}</Typography>
                </Box>
                <Typography sx={{fontSize:10,fontWeight:800,color:'#0f172a'}}>{f.title}</Typography>
              </Box>
              <Typography sx={{fontSize:9,color:'#15803d',lineHeight:1.6,whiteSpace:'pre-line'}}>BUY: {f.buy}</Typography>
              <Typography sx={{fontSize:9,color:'#dc2626',lineHeight:1.6,mt:0.5,whiteSpace:'pre-line'}}>SELL: {f.sell}</Typography>
            </Box>
          ))}
        </Box>
      </Box>

      {/* ── Tier legend ── */}
      <Box sx={{mt:2,p:1.5,borderRadius:'12px',bgcolor:'#f8fafc',border:'1.5px solid #e2e8f0'}}>
        <Typography sx={{fontSize:10,fontWeight:800,textTransform:'uppercase',letterSpacing:'.08em',color:'#94a3b8',mb:1}}>Tier Thresholds</Typography>
        <Box sx={{display:'flex',gap:1,flexWrap:'wrap'}}>
          {Object.entries(TIER_META).map(([t,m])=>(
            <Box key={t} sx={{display:'flex',alignItems:'center',gap:1,px:1.5,py:0.875,borderRadius:'10px',bgcolor:m.bg,border:`1.5px solid ${m.border}`,flex:1,minWidth:160}}>
              <Box sx={{width:28,height:28,borderRadius:'8px',bgcolor:m.color,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                <Typography sx={{fontSize:13,fontWeight:900,color:'#fff'}}>{t}</Typography>
              </Box>
              <Box>
                <Typography sx={{fontSize:11,fontWeight:800,color:m.color}}>{m.desc} · {m.score}</Typography>
                <Typography sx={{fontSize:10,color:'#64748b'}}>{m.action}</Typography>
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Dynamic Confidence Analysis — standalone card
// ─────────────────────────────────────────────────────────────────────────────
function DynamicConfidenceSection({ results }) {
  const [horizon,         setHorizon]         = useState('24_candles');
  const [sigFilter,       setSigFilter]        = useState('');
  const [tierFilter,      setTierFilter]       = useState('');
  const [pendingMin,      setPendingMin]       = useState('');
  const [pendingMax,      setPendingMax]       = useState('');
  const [activeMin,       setActiveMin]        = useState('');
  const [activeMax,       setActiveMax]        = useState('');
  const [downloading,     setDownloading]      = useState(false);
  const [excludedRulesets, setExcludedRulesets] = useState([]);    // rulesets to EXCLUDE
  const [includedRulesets, setIncludedRulesets] = useState([]);    // rulesets to INCLUDE ([] = all)
  const [excludeOpen,      setExcludeOpen]      = useState(false);
  const [includeOpen,      setIncludeOpen]      = useState(false);
  const excludeRef = useRef(null);
  const includeRef = useRef(null);

  // Indicator filters
  const [rsiMin,  setRsiMin]  = useState('');
  const [rsiMax,  setRsiMax]  = useState('');
  const [adxMin,  setAdxMin]  = useState('');
  const [adxMax,  setAdxMax]  = useState('');
  const [bbpMin,  setBbpMin]  = useState('');
  const [bbpMax,  setBbpMax]  = useState('');
  const [srsiMin, setSrsiMin] = useState('');
  const [srsiMax, setSrsiMax] = useState('');

  const hLabel = HORIZONS.find(h=>h.key===horizon)?.label;

  // Pre-compute dayWrMap from all results (no filter) so day bonus is stable
  const dayWrMap = useMemo(() => {
    const map = {};
    DOW_LABELS.forEach((label, idx) => {
      ['buy','sell'].forEach(sig => {
        const rows = results.filter(r => getDayIdx(r.candle_close_ts)===idx && r.signal===sig);
        const st   = calcStats(rows, '24_candles');
        map[`${label}|${sig}`] = st ? parseFloat(st.winRate) : 0;
      });
    });
    return map;
  }, [results]);

  // Enrich every signal with dynamic score + tier (computed once)
  const enriched = useMemo(() => results.map(r => {
    const facs     = calcF1F5(r);
    const dayBonus = calcDayBonus(r, dayWrMap);
    const dynScore = (r.confidence||100) + facs.total + dayBonus;
    const tier     = getTier(dynScore);
    return { ...r, ...facs, dayBonus, dynScore, tier };
  }), [results, dayWrMap]);

  // All unique rulesets from enriched (sorted)
  const allRulesets = useMemo(() => {
    const set = new Set(enriched.map(r => r.ruleset_number).filter(Boolean));
    return [...set].sort();
  }, [enriched]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = e => {
      if (excludeRef.current && !excludeRef.current.contains(e.target)) setExcludeOpen(false);
      if (includeRef.current && !includeRef.current.contains(e.target)) setIncludeOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Apply filters
  const filtered = useMemo(() => enriched.filter(r => {
    if (excludedRulesets.length > 0 && excludedRulesets.includes(r.ruleset_number)) return false;
    if (includedRulesets.length > 0 && !includedRulesets.includes(r.ruleset_number)) return false;
    if (sigFilter  && r.signal !== sigFilter) return false;
    if (tierFilter && r.tier   !== tierFilter) return false;
    if (activeMin  !== '' && r.dynScore < parseInt(activeMin)) return false;
    if (activeMax  !== '' && r.dynScore > parseInt(activeMax)) return false;
    const cd   = r.candle_data || {};
    const rsi  = cd.rsi;
    const adx  = cd.adx_data?.adx;
    const bbp  = cd.bb_data?.bbp;
    const srsi = cd.srsi_k;
    if (rsiMin  !== '' && (rsi  == null || rsi  < Number(rsiMin)))  return false;
    if (rsiMax  !== '' && (rsi  == null || rsi  > Number(rsiMax)))  return false;
    if (adxMin  !== '' && (adx  == null || adx  < Number(adxMin)))  return false;
    if (adxMax  !== '' && (adx  == null || adx  > Number(adxMax)))  return false;
    if (bbpMin  !== '' && (bbp  == null || bbp  < Number(bbpMin)))  return false;
    if (bbpMax  !== '' && (bbp  == null || bbp  > Number(bbpMax)))  return false;
    if (srsiMin !== '' && (srsi == null || srsi < Number(srsiMin))) return false;
    if (srsiMax !== '' && (srsi == null || srsi > Number(srsiMax))) return false;
    return true;
  }), [enriched, excludedRulesets, includedRulesets, sigFilter, tierFilter, activeMin, activeMax,
       rsiMin, rsiMax, adxMin, adxMax, bbpMin, bbpMax, srsiMin, srsiMax]);


  const excludedCount = useMemo(() => enriched.filter(r => excludedRulesets.includes(r.ruleset_number)).length, [enriched, excludedRulesets]);

  // Sorted by dynScore desc
  const sorted = useMemo(() => [...filtered].sort((a,b) => b.dynScore - a.dynScore), [filtered]);

  // Overall stats at chosen horizon
  const overall = calcStats(filtered, horizon);

  // Per-tier stats
  const tierStats = useMemo(() => ['A','B','C','D'].map(t => {
    const rows = enriched.filter(r => r.tier === t);
    const fRows= filtered.filter(r => r.tier === t);
    return { tier:t, total:rows.length, showing:fRows.length, ...calcStats(fRows, horizon) };
  }), [enriched, filtered, horizon]);

  const applyConf = () => { setActiveMin(pendingMin); setActiveMax(pendingMax); };
  const clearConf = () => { setActiveMin(''); setActiveMax(''); setPendingMin(''); setPendingMax(''); };

  const downloadDynReport = () => {
    setDownloading(true);
    const date = new Date().toISOString().split('T')[0];
    const lines = [];
    const csvRow = (...cols) => lines.push(
      cols.map(c => { const s = String(c??''); return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g,'""')}"` : s; }).join(',')
    );

    csvRow('Dynamic Confidence Report', `${filtered.length} signals shown`, date);
    csvRow('');

    // ── TIER SUMMARY ─────────────────────────────────────────────
    csvRow('TIER SUMMARY');
    csvRow('Tier','Desc','Score Range','Total Signals','Showing', ...HORIZONS.map(h=>h.label+' WR'), ...HORIZONS.map(h=>h.label+' Avg Return'), ...HORIZONS.map(h=>h.label+' Best'), ...HORIZONS.map(h=>h.label+' Worst'));
    ['A','B','C','D'].forEach(t => {
      const m     = TIER_META[t];
      const tRows = enriched.filter(r => r.tier===t);
      const fRows = filtered.filter(r => r.tier===t);
      const stats = HORIZONS.map(h => calcStats(fRows, h.key));
      csvRow(
        t, m.desc, m.score, tRows.length, fRows.length,
        ...stats.map(s => s ? s.winRate+'%' : '—'),
        ...stats.map(s => s ? (parseFloat(s.avgReturn)>=0?'+':'')+s.avgReturn+'%' : '—'),
        ...stats.map(s => s ? (parseFloat(s.best)>=0?'+':'')+s.best+'%' : '—'),
        ...stats.map(s => s ? (parseFloat(s.worst)>=0?'+':'')+s.worst+'%' : '—'),
      );
    });
    csvRow('');

    // ── PER-RULESET BY TIER ───────────────────────────────────────
    csvRow('PER-RULESET BREAKDOWN');
    csvRow('Ruleset','Signal','Tier','Count', ...HORIZONS.map(h=>h.label+' WR'), ...HORIZONS.map(h=>h.label+' Avg Return'));
    const rsMap = {};
    filtered.forEach(r => {
      const k = `${r.ruleset_number}|${r.signal}|${r.tier}`;
      if (!rsMap[k]) rsMap[k] = { ruleset:r.ruleset_number, signal:r.signal, tier:r.tier, rows:[] };
      rsMap[k].rows.push(r);
    });
    Object.values(rsMap)
      .sort((a,b) => a.tier.localeCompare(b.tier) || a.ruleset.localeCompare(b.ruleset))
      .forEach(({ ruleset, signal, tier, rows: rs }) => {
        const stats = HORIZONS.map(h => calcStats(rs, h.key));
        csvRow(
          ruleset, signal.toUpperCase(), tier, rs.length,
          ...stats.map(s => s ? s.winRate+'%' : '—'),
          ...stats.map(s => s ? (parseFloat(s.avgReturn)>=0?'+':'')+s.avgReturn+'%' : '—'),
        );
      });
    csvRow('');

    // ── INDIVIDUAL SIGNALS WITH FULL SCORE BREAKDOWN ─────────────
    csvRow('INDIVIDUAL SIGNALS — DYNAMIC SCORE BREAKDOWN');
    csvRow('Timestamp','Signal','Ruleset','Base Conf','F1 RSI','F2 ADX','F3 PriceChg','F4 StochRSI','F5 BBP','Day Bonus','Dyn Score','Tier', ...HORIZONS.map(h=>h.label+' Return'), 'Win/Loss');
    sorted.forEach(r => {
      const ret  = getReturn(r, '24_candles');
      const won  = ret!=null ? (r.signal==='buy'?ret>0:ret<0) : null;
      csvRow(
        r.candle_close_ts?.slice(0,16).replace('T',' '),
        r.signal?.toUpperCase(), r.ruleset_number,
        r.confidence, r.f1, r.f2, r.f3, r.f4, r.f5, r.dayBonus, r.dynScore, r.tier,
        ...HORIZONS.map(h => {
          const hd = r.candle_data?.future_performance_data?.horizons?.[h.key];
          if (!hd?.available) return '—';
          const v = hd.price_movement?.final_return_percent;
          return v!=null ? (parseFloat(v)>=0?'+':'')+parseFloat(v).toFixed(2)+'%' : '—';
        }),
        won===null?'—':won?'Win':'Loss',
      );
    });

    const blob = new Blob([lines.join('\n')], {type:'text/csv'});
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `DynamicConfidence_Report_${date}.csv`; a.click();
    URL.revokeObjectURL(url);
    setDownloading(false);
  };

  const MONO2 = "'JetBrains Mono','Fira Code',monospace";
  const fColor = v => v>0?'#15803d':v<0?'#dc2626':'#94a3b8';

  const fmtDivDay = ts => {
    if (!ts) return '—';
    const d = new Date(ts);
    if (isNaN(d)) return '—';
    const DAY_NAMES  = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const MON_NAMES  = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${DAY_NAMES[d.getUTCDay()]} ${MON_NAMES[d.getUTCMonth()]} ${d.getUTCDate()}`;
  };

  return (
    <Card
      title="Dynamic Confidence Analysis"
      subtitle="Score = base ruleset confidence + F1(RSI) + F2(ADX) + F3(price chg) + F4(StochRSI) + F5(BBP) + day bonus"
      style={{ mt:2 }}
    >

      {/* ── Horizon + Download ── */}
      <Box sx={{ display:'flex',justifyContent:'space-between',alignItems:'flex-end',mb:3,flexWrap:'wrap',gap:2 }}>
        <Box>
          <Typography sx={{ fontSize:10,fontWeight:800,textTransform:'uppercase',letterSpacing:'.1em',color:'#94a3b8',mb:1 }}>Horizon</Typography>
          <HorizonPicker value={horizon} onChange={setHorizon} />
        </Box>
        <Box onClick={downloading?undefined:downloadDynReport} sx={{
          px:2.5,py:1,borderRadius:'10px',cursor:downloading?'default':'pointer',fontSize:12,fontWeight:700,
          bgcolor:'#0f172a',color:'#fff',display:'flex',alignItems:'center',gap:1,whiteSpace:'nowrap',
          '&:hover':{bgcolor:'#1e293b'},userSelect:'none',opacity:downloading?0.7:1,
        }}>
          {downloading ? '⏳ Building…' : '↓ Download Dynamic Confidence Report'}
        </Box>
      </Box>

      {/* ── Tier summary cards ── */}
      <Box sx={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:1.5, mb:3 }}>
        {tierStats.map(ts => {
          const m   = TIER_META[ts.tier];
          const wr  = ts.winRate  ? parseFloat(ts.winRate)  : null;
          const ar  = ts.avgReturn? parseFloat(ts.avgReturn): null;
          const active = tierFilter === ts.tier;
          return (
            <Box key={ts.tier}
              onClick={() => setTierFilter(active ? '' : ts.tier)}
              sx={{ p:2, borderRadius:'14px', cursor:'pointer', transition:'all .2s',
                bgcolor: active ? m.bg : '#fff',
                border: `2px solid ${active ? m.color : m.border}`,
                boxShadow: active ? `0 0 0 2px ${m.border}` : 'none',
                '&:hover':{ borderColor:m.color, bgcolor:m.bg },
              }}>
              <Box sx={{ display:'flex', justifyContent:'space-between', alignItems:'center', mb:1 }}>
                <Box sx={{ width:32,height:32,borderRadius:'10px',bgcolor:m.color,
                  display:'flex',alignItems:'center',justifyContent:'center' }}>
                  <Typography sx={{ fontSize:16,fontWeight:900,color:'#fff' }}>{ts.tier}</Typography>
                </Box>
                <Typography sx={{ fontFamily:MONO2,fontSize:11,color:'#94a3b8' }}>{ts.total} signals</Typography>
              </Box>
              <Typography sx={{ fontSize:11,fontWeight:700,color:m.color,mb:0.25 }}>{m.desc} · {m.score}</Typography>
              <Typography sx={{ fontSize:10,color:'#64748b',mb:1 }}>{m.action}</Typography>
              {ts.total>0 ? (
                <>
                  <Typography sx={{ fontSize:18,fontWeight:900,color:wr!=null?WR_COLOR(wr):'#94a3b8',fontFamily:MONO2 }}>
                    {wr!=null?`${wr.toFixed(0)}%`:'—'}
                  </Typography>
                  <Typography sx={{ fontSize:10,color:'#64748b' }}>
                    WR at {hLabel} · avg {ar!=null?`${ar>=0?'+':''}${ar.toFixed(2)}%`:'—'}
                  </Typography>
                </>
              ) : (
                <Typography sx={{ fontSize:12,color:'#cbd5e1' }}>No signals</Typography>
              )}
              {active && (
                <Box sx={{ mt:0.75,px:1,py:0.3,borderRadius:'6px',bgcolor:m.color,display:'inline-block' }}>
                  <Typography sx={{ fontSize:9,fontWeight:800,color:'#fff' }}>✓ Filtering</Typography>
                </Box>
              )}
            </Box>
          );
        })}
      </Box>

      {/* ── Ruleset dropdowns ── */}
      <Box sx={{ mb:2, display:'flex', gap:2, flexWrap:'wrap' }}>

        {/* EXCLUDE dropdown */}
        <Box ref={excludeRef} sx={{ position:'relative', flex:'1', minWidth:240 }}>
          <Typography sx={{ fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'.1em', color:'#475569', mb:0.75 }}>
            Exclude rulesets
          </Typography>
          <Box onClick={() => { setExcludeOpen(v => !v); setIncludeOpen(false); }} sx={{
            height:48, borderRadius:'10px', border:`2px solid ${excludedRulesets.length>0?'#dc2626':'#e2e8f0'}`,
            bgcolor:'#fff', display:'flex', alignItems:'center', justifyContent:'space-between',
            px:1.5, cursor:'pointer', userSelect:'none', transition:'all .15s',
            '&:hover':{ borderColor: excludedRulesets.length>0?'#b91c1c':'#94a3b8' },
          }}>
            <Box sx={{ display:'flex', gap:0.5, flexWrap:'wrap', alignItems:'center', flex:1, overflow:'hidden' }}>
              {excludedRulesets.length === 0
                ? <Typography sx={{ fontSize:13, color:'#94a3b8', fontWeight:500 }}>None excluded — all shown</Typography>
                : excludedRulesets.map(rs => (
                    <Box key={rs} sx={{ display:'flex', alignItems:'center', gap:0.25, px:0.75, py:0.25,
                      borderRadius:'6px', bgcolor:'#fee2e2', border:'1px solid #fca5a5' }}>
                      <Typography sx={{ fontSize:10, fontWeight:700, color:'#dc2626', whiteSpace:'nowrap' }}>{rs}</Typography>
                      <Box onClick={e => { e.stopPropagation(); setExcludedRulesets(p=>p.filter(x=>x!==rs)); }}
                        sx={{ ml:0.25, cursor:'pointer', color:'#dc2626', fontSize:10, lineHeight:1, '&:hover':{ color:'#991b1b' } }}>✕</Box>
                    </Box>
                  ))
              }
            </Box>
            <Box sx={{ display:'flex', alignItems:'center', gap:0.5, flexShrink:0 }}>
              {excludedRulesets.length > 0 && (
                <Box onClick={e=>{ e.stopPropagation(); setExcludedRulesets([]); }}
                  sx={{ px:0.75,py:0.25,borderRadius:'6px',bgcolor:'#fef2f2',color:'#dc2626',fontSize:10,fontWeight:700,cursor:'pointer','&:hover':{bgcolor:'#fee2e2'} }}>
                  Clear
                </Box>
              )}
              <Typography sx={{ fontSize:12, color:'#94a3b8', ml:0.5 }}>{excludeOpen?'▲':'▼'}</Typography>
            </Box>
          </Box>
          {excludeOpen && (
            <Box sx={{ position:'absolute', top:'calc(100% + 4px)', left:0, right:0, zIndex:999,
              bgcolor:'#fff', border:'2px solid #e2e8f0', borderRadius:'12px', boxShadow:'0 8px 24px rgba(0,0,0,.12)',
              maxHeight:320, overflowY:'auto' }}>
              <Box sx={{ p:1, borderBottom:'1px solid #f1f5f9', display:'flex', gap:0.75 }}>
                <Box onClick={()=>setExcludedRulesets([...allRulesets])} sx={{
                  px:1.5,py:0.5,borderRadius:'6px',bgcolor:'#fee2e2',color:'#dc2626',fontSize:10,fontWeight:800,cursor:'pointer','&:hover':{bgcolor:'#fecaca'}
                }}>Exclude all</Box>
                <Box onClick={()=>setExcludedRulesets([])} sx={{
                  px:1.5,py:0.5,borderRadius:'6px',bgcolor:'#f1f5f9',color:'#475569',fontSize:10,fontWeight:800,cursor:'pointer','&:hover':{bgcolor:'#e2e8f0'}
                }}>Clear</Box>
              </Box>
              {allRulesets.map(rs => {
                const checked = excludedRulesets.includes(rs);
                const isBuy   = !rs.toLowerCase().includes('sell');
                return (
                  <Box key={rs} onClick={() => setExcludedRulesets(p => checked ? p.filter(x=>x!==rs) : [...p, rs])}
                    sx={{ display:'flex', alignItems:'center', gap:1.5, px:2, py:1, cursor:'pointer',
                      bgcolor: checked ? '#fff5f5' : 'transparent',
                      '&:hover':{ bgcolor: checked?'#fee2e2':'#f8fafc' },
                      borderBottom:'0.5px solid #f1f5f9' }}>
                    <Box sx={{ width:16, height:16, borderRadius:'4px', flexShrink:0,
                      bgcolor: checked ? '#dc2626' : '#fff',
                      border:`2px solid ${checked?'#dc2626':'#cbd5e1'}`,
                      display:'flex', alignItems:'center', justifyContent:'center' }}>
                      {checked && <Typography sx={{ fontSize:10, color:'#fff', fontWeight:900, lineHeight:1 }}>✓</Typography>}
                    </Box>
                    <Box sx={{ flex:1, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                      <Typography sx={{ fontSize:12, fontWeight:600, color: checked?'#dc2626':'#1e293b' }}>{rs}</Typography>
                      <Box sx={{ px:0.75,py:0.2,borderRadius:'4px',
                        bgcolor: isBuy?'#dcfce7':'#fee2e2', color: isBuy?'#15803d':'#dc2626',
                        fontSize:9, fontWeight:800 }}>
                        {isBuy?'BUY':'SELL'}
                      </Box>
                    </Box>
                  </Box>
                );
              })}
            </Box>
          )}
          {excludedRulesets.length > 0 && (
            <Typography sx={{ fontSize:10, color:'#dc2626', mt:0.5, fontWeight:600 }}>
              −{excludedCount} signals removed
            </Typography>
          )}
        </Box>

        {/* INCLUDE (show only) dropdown */}
        <Box ref={includeRef} sx={{ position:'relative', flex:'1', minWidth:240 }}>
          <Typography sx={{ fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'.1em', color:'#475569', mb:0.75 }}>
            Show only rulesets
          </Typography>
          <Box onClick={() => { setIncludeOpen(v => !v); setExcludeOpen(false); }} sx={{
            height:48, borderRadius:'10px', border:`2px solid ${includedRulesets.length>0?'#1d4ed8':'#e2e8f0'}`,
            bgcolor:'#fff', display:'flex', alignItems:'center', justifyContent:'space-between',
            px:1.5, cursor:'pointer', userSelect:'none', transition:'all .15s',
            '&:hover':{ borderColor: includedRulesets.length>0?'#1e40af':'#94a3b8' },
          }}>
            <Box sx={{ display:'flex', gap:0.5, flexWrap:'wrap', alignItems:'center', flex:1, overflow:'hidden' }}>
              {includedRulesets.length === 0
                ? <Typography sx={{ fontSize:13, color:'#94a3b8', fontWeight:500 }}>All rulesets — no filter</Typography>
                : includedRulesets.map(rs => (
                    <Box key={rs} sx={{ display:'flex', alignItems:'center', gap:0.25, px:0.75, py:0.25,
                      borderRadius:'6px', bgcolor:'#dbeafe', border:'1px solid #93c5fd' }}>
                      <Typography sx={{ fontSize:10, fontWeight:700, color:'#1d4ed8', whiteSpace:'nowrap' }}>{rs}</Typography>
                      <Box onClick={e => { e.stopPropagation(); setIncludedRulesets(p=>p.filter(x=>x!==rs)); }}
                        sx={{ ml:0.25, cursor:'pointer', color:'#1d4ed8', fontSize:10, lineHeight:1, '&:hover':{ color:'#1e3a8a' } }}>✕</Box>
                    </Box>
                  ))
              }
            </Box>
            <Box sx={{ display:'flex', alignItems:'center', gap:0.5, flexShrink:0 }}>
              {includedRulesets.length > 0 && (
                <Box onClick={e=>{ e.stopPropagation(); setIncludedRulesets([]); }}
                  sx={{ px:0.75,py:0.25,borderRadius:'6px',bgcolor:'#eff6ff',color:'#1d4ed8',fontSize:10,fontWeight:700,cursor:'pointer','&:hover':{bgcolor:'#dbeafe'} }}>
                  Clear
                </Box>
              )}
              <Typography sx={{ fontSize:12, color:'#94a3b8', ml:0.5 }}>{includeOpen?'▲':'▼'}</Typography>
            </Box>
          </Box>
          {includeOpen && (
            <Box sx={{ position:'absolute', top:'calc(100% + 4px)', left:0, right:0, zIndex:999,
              bgcolor:'#fff', border:'2px solid #e2e8f0', borderRadius:'12px', boxShadow:'0 8px 24px rgba(0,0,0,.12)',
              maxHeight:320, overflowY:'auto' }}>
              <Box sx={{ p:1, borderBottom:'1px solid #f1f5f9', display:'flex', gap:0.75 }}>
                <Box onClick={()=>setIncludedRulesets([...allRulesets])} sx={{
                  px:1.5,py:0.5,borderRadius:'6px',bgcolor:'#dbeafe',color:'#1d4ed8',fontSize:10,fontWeight:800,cursor:'pointer','&:hover':{bgcolor:'#bfdbfe'}
                }}>Select all</Box>
                <Box onClick={()=>setIncludedRulesets([])} sx={{
                  px:1.5,py:0.5,borderRadius:'6px',bgcolor:'#f1f5f9',color:'#475569',fontSize:10,fontWeight:800,cursor:'pointer','&:hover':{bgcolor:'#e2e8f0'}
                }}>Clear</Box>
              </Box>
              {allRulesets.map(rs => {
                const checked = includedRulesets.includes(rs);
                const isBuy   = !rs.toLowerCase().includes('sell');
                return (
                  <Box key={rs} onClick={() => setIncludedRulesets(p => checked ? p.filter(x=>x!==rs) : [...p, rs])}
                    sx={{ display:'flex', alignItems:'center', gap:1.5, px:2, py:1, cursor:'pointer',
                      bgcolor: checked ? '#eff6ff' : 'transparent',
                      '&:hover':{ bgcolor: checked?'#dbeafe':'#f8fafc' },
                      borderBottom:'0.5px solid #f1f5f9' }}>
                    <Box sx={{ width:16, height:16, borderRadius:'4px', flexShrink:0,
                      bgcolor: checked ? '#1d4ed8' : '#fff',
                      border:`2px solid ${checked?'#1d4ed8':'#cbd5e1'}`,
                      display:'flex', alignItems:'center', justifyContent:'center' }}>
                      {checked && <Typography sx={{ fontSize:10, color:'#fff', fontWeight:900, lineHeight:1 }}>✓</Typography>}
                    </Box>
                    <Box sx={{ flex:1, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                      <Typography sx={{ fontSize:12, fontWeight:600, color: checked?'#1d4ed8':'#1e293b' }}>{rs}</Typography>
                      <Box sx={{ px:0.75,py:0.2,borderRadius:'4px',
                        bgcolor: isBuy?'#dcfce7':'#fee2e2', color: isBuy?'#15803d':'#dc2626',
                        fontSize:9, fontWeight:800 }}>
                        {isBuy?'BUY':'SELL'}
                      </Box>
                    </Box>
                  </Box>
                );
              })}
            </Box>
          )}
          {includedRulesets.length > 0 && (
            <Typography sx={{ fontSize:10, color:'#1d4ed8', mt:0.5, fontWeight:600 }}>
              Showing {includedRulesets.length} of {allRulesets.length} rulesets
            </Typography>
          )}
        </Box>

      </Box>


      {/* ── Filter row ── */}
      <Box sx={{ display:'flex', gap:2, mb:2.5, flexWrap:'wrap', alignItems:'flex-start',
        p:2, borderRadius:'14px', bgcolor:'#f8fafc', border:'1.5px solid #e2e8f0' }}>

        {/* Signal */}
        <Box>
          <Typography sx={{ fontSize:10,fontWeight:800,textTransform:'uppercase',letterSpacing:'.1em',color:'#64748b',mb:1 }}>Signal</Typography>
          <Box sx={{ display:'flex',gap:0.75 }}>
            {[{v:'',l:'All'},{v:'buy',l:'Buy'},{v:'sell',l:'Sell'}].map(s=>(
              <Box key={s.v} onClick={()=>setSigFilter(s.v)} sx={{
                px:1.75,py:0.875,borderRadius:'10px',cursor:'pointer',fontSize:13,fontWeight:800,
                bgcolor:sigFilter===s.v?(s.v==='buy'?'#15803d':s.v==='sell'?'#dc2626':'#0f172a'):'#fff',
                color: sigFilter===s.v?'#fff':'#64748b',
                border:`2px solid ${sigFilter===s.v?(s.v==='buy'?'#15803d':s.v==='sell'?'#dc2626':'#0f172a'):'#e2e8f0'}`,
                transition:'all .15s',
              }}>{s.l}</Box>
            ))}
          </Box>
        </Box>

        {/* Dynamic score range */}
        <Box>
          <Typography sx={{ fontSize:10,fontWeight:800,textTransform:'uppercase',letterSpacing:'.1em',color:'#64748b',mb:1 }}>
            Dynamic Score Range
          </Typography>
          <Box sx={{ display:'flex',gap:1,alignItems:'center',mb:1 }}>
            <input type="number" placeholder="Min" value={pendingMin}
              onChange={e=>setPendingMin(e.target.value)}
              onKeyDown={e=>e.key==='Enter'&&applyConf()}
              style={{ width:84,padding:'10px 12px',borderRadius:'10px',
                border:`2px solid ${pendingMin?'#1d4ed8':'#e2e8f0'}`,
                fontSize:14,fontFamily:'inherit',outline:'none',fontWeight:700 }} />
            <Typography sx={{ fontSize:18,color:'#cbd5e1',fontWeight:200 }}>–</Typography>
            <input type="number" placeholder="Max" value={pendingMax}
              onChange={e=>setPendingMax(e.target.value)}
              onKeyDown={e=>e.key==='Enter'&&applyConf()}
              style={{ width:84,padding:'10px 12px',borderRadius:'10px',
                border:`2px solid ${pendingMax?'#1d4ed8':'#e2e8f0'}`,
                fontSize:14,fontFamily:'inherit',outline:'none',fontWeight:700 }} />
            <Box onClick={applyConf} sx={{
              px:2,py:1,borderRadius:'10px',cursor:'pointer',bgcolor:'#0f172a',color:'#fff',
              fontSize:12,fontWeight:800,userSelect:'none',transition:'all .15s',
              '&:hover':{bgcolor:'#1e293b'},
              opacity:(pendingMin||pendingMax)?1:0.35,
              pointerEvents:(pendingMin||pendingMax)?'auto':'none',
            }}>Apply</Box>
            {(activeMin||activeMax) && (
              <Box onClick={clearConf} sx={{
                px:1.5,py:1,borderRadius:'10px',bgcolor:'#fee2e2',color:'#dc2626',
                border:'1.5px solid #fca5a5',fontSize:12,fontWeight:800,cursor:'pointer',
              }}>✕ Clear</Box>
            )}
          </Box>
          {/* Active badge */}
          {(activeMin||activeMax) && (
            <Box sx={{ display:'inline-flex',gap:0.5,px:1.25,py:0.4,borderRadius:'8px',
              bgcolor:'#eff6ff',border:'1.5px solid #93c5fd',mb:0.5 }}>
              <Typography sx={{ fontSize:10,fontWeight:700,color:'#1d4ed8' }}>
                Active: {activeMin||'any'} – {activeMax||'any'}
              </Typography>
            </Box>
          )}
          {/* Tier quick-set */}
          <Box sx={{ display:'flex',gap:0.75,flexWrap:'wrap',mt:0.5 }}>
            {Object.entries(TIER_META).map(([t,m])=>(
              <Box key={t} onClick={()=>{
                const ranges={A:['230',''],B:['190','229'],C:['150','189'],D:['','149']};
                const [mn,mx]=ranges[t];
                setPendingMin(mn); setPendingMax(mx);
                setActiveMin(mn);  setActiveMax(mx);
                setTierFilter(t);
              }} sx={{ px:1.5,py:0.625,borderRadius:'8px',cursor:'pointer',bgcolor:m.bg,color:m.color,
                border:`1.5px solid ${m.border}`,fontSize:10,fontWeight:800,'&:hover':{opacity:.85} }}>
                {t}: {m.score}
              </Box>
            ))}
            {(activeMin||activeMax||tierFilter) && (
              <Box onClick={()=>{ clearConf(); setTierFilter(''); }} sx={{
                px:1.5,py:0.625,borderRadius:'8px',cursor:'pointer',bgcolor:'#f1f5f9',
                color:'#64748b',border:'1.5px solid #e2e8f0',fontSize:10,fontWeight:800 }}>All</Box>
            )}
          </Box>
        </Box>

        {/* ── Indicator filters ── */}
        {[
          { label:'RSI', min:rsiMin, max:rsiMax, setMin:setRsiMin, setMax:setRsiMax, ph:['0','100'] },
          { label:'ADX', min:adxMin, max:adxMax, setMin:setAdxMin, setMax:setAdxMax, ph:['0','100'] },
          { label:'BBP (%B)', min:bbpMin, max:bbpMax, setMin:setBbpMin, setMax:setBbpMax, ph:['-0.5','1.5'] },
          { label:'StochRSI-K', min:srsiMin, max:srsiMax, setMin:setSrsiMin, setMax:setSrsiMax, ph:['0','100'] },
        ].map(f => (
          <Box key={f.label}>
            <Typography sx={{ fontSize:10,fontWeight:800,textTransform:'uppercase',letterSpacing:'.1em',color:'#64748b',mb:1 }}>
              {f.label}
            </Typography>
            <Box sx={{ display:'flex',gap:1,alignItems:'center' }}>
              <input type="number" placeholder={f.ph[0]} value={f.min}
                onChange={e=>f.setMin(e.target.value)}
                style={{ width:72,padding:'10px 10px',borderRadius:'10px',
                  border:`2px solid ${f.min?'#7c3aed':'#e2e8f0'}`,
                  fontSize:13,fontFamily:'inherit',outline:'none',fontWeight:600 }} />
              <Typography sx={{ fontSize:14,color:'#cbd5e1',fontWeight:200 }}>–</Typography>
              <input type="number" placeholder={f.ph[1]} value={f.max}
                onChange={e=>f.setMax(e.target.value)}
                style={{ width:72,padding:'10px 10px',borderRadius:'10px',
                  border:`2px solid ${f.max?'#7c3aed':'#e2e8f0'}`,
                  fontSize:13,fontFamily:'inherit',outline:'none',fontWeight:600 }} />
              {(f.min||f.max) && (
                <Box onClick={()=>{f.setMin('');f.setMax('');}} sx={{
                  px:1.25,py:0.875,borderRadius:'8px',bgcolor:'#faf5ff',color:'#7c3aed',
                  border:'1.5px solid #c4b5fd',fontSize:11,fontWeight:800,cursor:'pointer',
                  userSelect:'none','&:hover':{bgcolor:'#f3e8ff'},
                }}>✕</Box>
              )}
            </Box>
            {(f.min||f.max) && (
              <Box sx={{ mt:0.5,display:'inline-flex',px:1,py:0.25,borderRadius:'6px',bgcolor:'#faf5ff',border:'1px solid #c4b5fd' }}>
                <Typography sx={{ fontSize:9,fontWeight:700,color:'#7c3aed' }}>
                  {f.min||'any'} – {f.max||'any'}
                </Typography>
              </Box>
            )}
          </Box>
        ))}

        {/* Signal count */}
        <Box sx={{ ml:'auto', alignSelf:'center', textAlign:'right' }}>
          <Typography sx={{ fontSize:28,fontWeight:900,color:'#1d4ed8',fontFamily:MONO2,lineHeight:1 }}>
            {filtered.length}
          </Typography>
          <Typography sx={{ fontSize:10,color:'#94a3b8' }}>of {results.length} signals</Typography>
        </Box>
      </Box>

      {/* ── Overall stats at horizon ── */}
      {overall && (
        <Box sx={{ display:'flex',gap:1.5,flexWrap:'wrap',mb:3 }}>
          {[
            { l:'Signals',    v:overall.total,                                                             c:'#1d4ed8' },
            { l:'Win Rate',   v:`${overall.winRate}%`,                                                     c:parseFloat(overall.winRate)>=50?'#15803d':'#dc2626' },
            { l:'Avg Return', v:`${parseFloat(overall.avgReturn)>=0?'+':''}${overall.avgReturn}%`,         c:parseFloat(overall.avgReturn)>=0?'#15803d':'#dc2626' },
            { l:'Avg Win',    v:overall.avgWin !=null?`+${overall.avgWin}%`:'—',                           c:'#15803d' },
            { l:'Avg Loss',   v:overall.avgLoss!=null?`${overall.avgLoss}%`:'—',                           c:'#dc2626' },
            { l:'Best',       v:`${parseFloat(overall.best)>=0?'+':''}${overall.best}%`,                  c:'#15803d' },
            { l:'Worst',      v:`${parseFloat(overall.worst)>=0?'+':''}${overall.worst}%`,                c:'#dc2626' },
          ].map(m=><StatBox key={m.l} label={m.l} value={m.v} color={m.c}/>)}
        </Box>
      )}

      {/* ── Signal table with full score breakdown ── */}
      <SectionLabel icon="⚡">All Signals — Dynamic Score Breakdown (sorted highest → lowest)</SectionLabel>
      <Box sx={{ overflowX:'auto', mb:3, '& tbody tr:hover': { bgcolor:'#f0f9ff !important', outline:'none' } }}>
        <table style={{ width:'100%', borderCollapse:'collapse', fontSize:11 }}>
          <thead>
            <tr style={{ background:'#f1f5f9' }}>
              {['Time (UTC)','Sig','Ruleset','Base','F1 RSI','F2 ADX','F3 PC','F4 sRSI','F5 BBP','Day Bonus','Dyn Score','Tier','RSI','ADX','BBP','sRSI-K','Div Len','Div From Candle',`${hLabel} Return`,'Result'].map(h=>(
                <th key={h} style={{ padding:'8px 10px',textAlign:'left',fontWeight:800,color:'#64748b',
                  fontSize:9,textTransform:'uppercase',letterSpacing:'.07em',
                  borderBottom:'2px solid #e2e8f0',whiteSpace:'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r,i) => {
              const tm  = TIER_META[r.tier];
              const ret = getReturn(r, horizon);
              const won = ret!=null ? (r.signal==='buy' ? ret>0 : ret<0) : null;
              const retColor = ret==null?'#94a3b8':won?'#15803d':'#dc2626';
              const retStr   = ret!=null?`${ret>=0?'+':''}${ret.toFixed(2)}%`:'—';
              const resultLabel = ret==null?'—':won?'✓ Win':'✗ Loss';
              const dbColor = r.dayBonus>0?'#15803d':r.dayBonus<0?'#dc2626':'#94a3b8';
              const dbStr   = r.dayBonus>0?`+${r.dayBonus}`:r.dayBonus===0?'0':`${r.dayBonus}`;
              return (
                <tr key={r.id||i} style={{
                  background:i%2===0?'#fff':'#f8fafc',
                  borderBottom:'1px solid #f1f5f9',
                }}>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontSize:10,color:'#64748b',whiteSpace:'nowrap' }}>
                    {r.candle_close_ts?.slice(0,16).replace('T',' ')}
                  </td>
                  <td style={{ padding:'7px 10px' }}>
                    <Box sx={{ display:'inline-block',px:0.875,py:0.2,borderRadius:'6px',fontSize:10,fontWeight:800,
                      bgcolor:r.signal==='buy'?'#f0fdf4':'#fef2f2',color:r.signal==='buy'?'#15803d':'#dc2626' }}>
                      {r.signal?.toUpperCase()}
                    </Box>
                  </td>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontWeight:700,color:'#1d4ed8',fontSize:10 }}>{r.ruleset_number}</td>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontWeight:600 }}>{r.confidence}</td>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontWeight:700,color:fColor(r.f1) }}>{r.f1>0?`+${r.f1}`:r.f1}</td>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontWeight:700,color:fColor(r.f2) }}>{r.f2>0?`+${r.f2}`:r.f2}</td>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontWeight:700,color:fColor(r.f3) }}>{r.f3>0?`+${r.f3}`:r.f3}</td>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontWeight:700,color:fColor(r.f4) }}>{r.f4>0?`+${r.f4}`:r.f4}</td>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontWeight:700,color:fColor(r.f5) }}>{r.f5>0?`+${r.f5}`:r.f5}</td>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontWeight:800,color:dbColor }}>{dbStr}</td>
                  <td style={{ padding:'7px 10px' }}>
                    <Box sx={{ display:'inline-flex',alignItems:'center',gap:0.5,px:1,py:0.3,
                      borderRadius:'8px',bgcolor:tm.bg,border:`1.5px solid ${tm.border}` }}>
                      <Typography sx={{ fontFamily:MONO2,fontSize:12,fontWeight:900,color:tm.color }}>{r.dynScore}</Typography>
                    </Box>
                  </td>
                  <td style={{ padding:'7px 10px' }}>
                    <Box sx={{ display:'inline-flex',alignItems:'center',justifyContent:'center',
                      width:26,height:26,borderRadius:'8px',bgcolor:tm.color }}>
                      <Typography sx={{ fontSize:12,fontWeight:900,color:'#fff' }}>{r.tier}</Typography>
                    </Box>
                  </td>
                  {/* RSI value */}
                  {(() => {
                    const v = r.candle_data?.rsi;
                    return (
                      <td style={{ padding:'7px 10px',fontFamily:MONO2,fontSize:11,fontWeight:700,
                        color: v==null?'#cbd5e1':v<30?'#15803d':v>70?'#dc2626':'#475569' }}>
                        {v!=null ? parseFloat(v).toFixed(1) : '—'}
                      </td>
                    );
                  })()}
                  {/* ADX value */}
                  {(() => {
                    const v = r.candle_data?.adx_data?.adx;
                    return (
                      <td style={{ padding:'7px 10px',fontFamily:MONO2,fontSize:11,fontWeight:700,
                        color: v==null?'#cbd5e1':v>=40?'#1d4ed8':v>=25?'#475569':'#94a3b8' }}>
                        {v!=null ? parseFloat(v).toFixed(1) : '—'}
                      </td>
                    );
                  })()}
                  {/* BBP value */}
                  {(() => {
                    const v = r.candle_data?.bb_data?.bbp;
                    return (
                      <td style={{ padding:'7px 10px',fontFamily:MONO2,fontSize:11,fontWeight:700,
                        color: v==null?'#cbd5e1':v<0?'#15803d':v>1?'#dc2626':'#475569' }}>
                        {v!=null ? parseFloat(v).toFixed(3) : '—'}
                      </td>
                    );
                  })()}
                  {/* sRSI-K value */}
                  {(() => {
                    const v = r.candle_data?.srsi_k;
                    return (
                      <td style={{ padding:'7px 10px',fontFamily:MONO2,fontSize:11,fontWeight:700,
                        color: v==null?'#cbd5e1':v<10?'#15803d':v>90?'#dc2626':'#475569' }}>
                        {v!=null ? parseFloat(v).toFixed(1) : '—'}
                      </td>
                    );
                  })()}
                  {/* Divergence length */}
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontSize:11,color:'#475569',fontWeight:600 }}>
                    {r.candle_data?.divergence_data?.length ?? '—'}
                  </td>
                  {/* Divergence from-candle date/time — prefer UTC ts for reliable day-of-week */}
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontSize:10,color:'#64748b',whiteSpace:'nowrap' }}>
                    {(() => {
                      const ts = r.candle_data?.divergence_data?.from_candle_ts_utc
                             || r.candle_data?.divergence_data?.from_candle_ts_pdt;
                      if (!ts) return '—';
                      return fmtDivDay(ts);
                    })()}
                  </td>
                  <td style={{ padding:'7px 10px',fontFamily:MONO2,fontWeight:700,color:retColor }}>{retStr}</td>
                  <td style={{ padding:'7px 10px',fontSize:10,fontWeight:700,
                    color:won===null?'#94a3b8':won?'#15803d':'#dc2626',whiteSpace:'nowrap' }}>{resultLabel}</td>
                </tr>
              );
            })}
            {sorted.length===0 && (
              <tr><td colSpan={20} style={{ padding:'32px',textAlign:'center',color:'#94a3b8',fontSize:13 }}>
                No signals match the current filters
              </td></tr>
            )}
          </tbody>
        </table>
      </Box>

      {/* ── Factor reference ── */}
      <SectionLabel icon="🧮">Score Factors</SectionLabel>
      <Box sx={{ display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:1.25,mb:2 }}>
        {[
          { code:'F1',title:'RSI Depth',        buy:'<20→+30 · 20–25→+20 · 25–30→+5',         sell:'>82→+30 · 78–82→+20 · 72–78→+5 · 65–72→−10' },
          { code:'F2',title:'ADX Strength',     buy:'≥55→+30 · 40–55→+20 · 30–40→+10',        sell:'same as buy' },
          { code:'F3',title:'Price Chg Depth',  buy:'|>10%|→+30 · |5–10%|→+20 · |2–5%|→+10 · |<1%|→−15', sell:'same as buy' },
          { code:'F4',title:'StochRSI-K',       buy:'<5→+20 · 5–10→+10',                      sell:'>95→+20 · 90–95→+10' },
          { code:'F5',title:'BB Position (BBP)',buy:'<−0.15→+20 · <−0.05→+10',                sell:'>1.15→+20 · >1.05→+10' },
        ].map(f=>(
          <Box key={f.code} sx={{ p:1.5,borderRadius:'12px',bgcolor:'#f8fafc',border:'1.5px solid #e2e8f0' }}>
            <Box sx={{ display:'flex',alignItems:'center',gap:0.75,mb:0.75 }}>
              <Box sx={{ width:22,height:22,borderRadius:'50%',bgcolor:'#0f172a',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
                <Typography sx={{ fontSize:9,fontWeight:900,color:'#fff' }}>{f.code}</Typography>
              </Box>
              <Typography sx={{ fontSize:10,fontWeight:800,color:'#0f172a' }}>{f.title}</Typography>
            </Box>
            <Typography sx={{ fontSize:9,color:'#15803d',lineHeight:1.7 }}>BUY: {f.buy}</Typography>
            <Typography sx={{ fontSize:9,color:'#dc2626',lineHeight:1.7,mt:0.3 }}>SELL: {f.sell}</Typography>
          </Box>
        ))}
      </Box>

      {/* ── Tier legend ── */}
      <Box sx={{ display:'flex',gap:1,flexWrap:'wrap' }}>
        {Object.entries(TIER_META).map(([t,m])=>(
          <Box key={t} sx={{ display:'flex',alignItems:'center',gap:1,px:1.75,py:1,borderRadius:'10px',
            bgcolor:m.bg,border:`1.5px solid ${m.border}`,flex:1,minWidth:160 }}>
            <Box sx={{ width:28,height:28,borderRadius:'8px',bgcolor:m.color,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0 }}>
              <Typography sx={{ fontSize:13,fontWeight:900,color:'#fff' }}>{t}</Typography>
            </Box>
            <Box>
              <Typography sx={{ fontSize:11,fontWeight:800,color:m.color }}>{m.desc} · {m.score}</Typography>
              <Typography sx={{ fontSize:10,color:'#64748b' }}>{m.action}</Typography>
            </Box>
          </Box>
        ))}
      </Box>
    </Card>
  );
}
