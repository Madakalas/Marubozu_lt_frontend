import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Box, Grid, Typography, Button, Paper, MenuItem, Select,
  CircularProgress, Chip, Tooltip as MuiTooltip,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import { useAppCtx } from '../context/AppContext';
import { API, INTERVALS, apiPost, apiFetch, fmt } from '../api';
import { PageHeader, Card, Alert } from '../components/UI';
import { COLOR } from '../theme';

const selectSx = { fontSize: 13, height: 38 };
const MONO     = "'JetBrains Mono','Fira Code',monospace";
const POLL_MS  = 1000;

/* ── Job cell styles ── */
const JOB_STYLE = {
  pending: { bg:'#fef9c3', border:'#fde047', text:'#854d0e', dot:'#eab308' },
  running: { bg:'#dbeafe', border:'#60a5fa', text:'#1e40af', dot:'#3b82f6' },
  done:    { bg:'#dcfce7', border:'#4ade80', text:'#166534', dot:'#22c55e' },
  error:   { bg:'#fee2e2', border:'#f87171', text:'#991b1b', dot:'#ef4444' },
  empty:   { bg:'#f8fafc', border:'#e2e8f0', text:'#94a3b8', dot:'#e2e8f0' },
};

function tfLabel(iv) {
  const map = {
    '1min':'1m','5min':'5m','15min':'15m','30min':'30m',
    '1hour':'1h','2hour':'2h','4hour':'4h','8hour':'8h',
    '12hour':'12h','1day':'1D','1week':'1W',
  };
  return map[iv] || iv;
}

/* ── Matrix Cell ── */
function BacktestCell({ job, ticker, interval }) {
  const s         = JOB_STYLE[job?.status || 'empty'];
  const isRunning = job?.status === 'running';
  const isPending = job?.status === 'pending';
  const isDone    = job?.status === 'done';
  const isError   = job?.status === 'error';

  const cellContent = () => {
    if (isRunning) {
      if (job.candles_total > 0) {
        return (
          <Box sx={{ display:'flex', flexDirection:'column', alignItems:'center', gap:0.3, width:'100%', px:0.5 }}>
            <Box sx={{ width:'100%', height:4, borderRadius:2, bgcolor:'#bfdbfe', overflow:'hidden' }}>
              <Box sx={{ width:`${job.pct}%`, height:'100%', bgcolor:'#3b82f6', borderRadius:2, transition:'width 0.5s ease' }} />
            </Box>
            <Typography sx={{ fontSize:10, fontFamily:MONO, color:s.text, fontWeight:700, lineHeight:1 }}>
              {job.pct}%
            </Typography>
          </Box>
        );
      }
      return (
        <Box sx={{ display:'flex', alignItems:'center', gap:0.5 }}>
          <CircularProgress size={12} sx={{ color:'#3b82f6' }} />
          <Typography sx={{ fontSize:9, fontFamily:MONO, color:s.text, fontWeight:600 }}>run</Typography>
        </Box>
      );
    }
    if (isPending) return (
      <Box sx={{ display:'flex', alignItems:'center', gap:0.5 }}>
        <Box sx={{ width:8, height:8, borderRadius:'50%', bgcolor:'#eab308',
          animation:'pulse 1.5s ease-in-out infinite',
          '@keyframes pulse': { '0%,100%': { opacity:1 }, '50%': { opacity:0.4 } }
        }} />
        <Typography sx={{ fontSize:10, fontFamily:MONO, color:s.text, fontWeight:600 }}>wait</Typography>
      </Box>
    );
    if (isDone) return (
      <Box sx={{ display:'flex', flexDirection:'column', alignItems:'center' }}>
        <Typography sx={{ fontSize:12, color:s.text, fontWeight:800 }}>✓</Typography>
        {job.signals_found > 0 && (
          <Typography sx={{ fontSize:9, color:s.text, fontFamily:MONO }}>{job.signals_found} sig</Typography>
        )}
      </Box>
    );
    if (isError) return <Typography sx={{ fontSize:12, color:s.text, fontWeight:800 }}>✗</Typography>;
    return <Typography sx={{ fontSize:11, color:s.text, opacity:0.4 }}>—</Typography>;
  };

  const tooltipContent = job ? (
    <Box sx={{ p:0.5 }}>
      <Box sx={{ display:'flex', alignItems:'center', gap:1, mb:0.5 }}>
        {job.serial_no && (
          <Typography sx={{ fontSize:10, fontFamily:MONO, bgcolor:'#334155', color:'#94a3b8',
            px:0.75, py:0.25, borderRadius:0.75, fontWeight:700 }}>
            #{job.serial_no}
          </Typography>
        )}
        <Typography fontWeight={700} sx={{ fontSize:12 }}>{ticker} / {interval}</Typography>
      </Box>
      <Typography sx={{ fontSize:11 }}>
        Status: <strong style={{ color: s.dot }}>{job.status.toUpperCase()}</strong>
      </Typography>
      {job.candles_total > 0 && (
        <Typography sx={{ fontSize:11 }}>
          {job.candles_done.toLocaleString()} / {job.candles_total.toLocaleString()} candles ({job.pct}%)
        </Typography>
      )}
      {job.signals_found > 0 && (
        <Typography sx={{ fontSize:11, color:'#22c55e' }}>
          {job.signals_found} signals found
        </Typography>
      )}
      {job.error_msg && <Typography sx={{ fontSize:11, color:'#ef4444', mt:0.5 }}>{job.error_msg}</Typography>}
      {job.queued_at && (
        <Typography sx={{ fontSize:10, color:'text.disabled', mt:0.5 }}>
          Queued: {new Date(job.queued_at).toLocaleString()}
        </Typography>
      )}
      {job.started_at && (
        <Typography sx={{ fontSize:10, color:'text.disabled' }}>
          Started: {new Date(job.started_at).toLocaleString()}
        </Typography>
      )}
      {job.finished_at && (
        <Typography sx={{ fontSize:10, color:'text.disabled' }}>
          Finished: {new Date(job.finished_at).toLocaleString()}
        </Typography>
      )}
    </Box>
  ) : `${ticker} / ${interval} — not queued`;

  return (
    <MuiTooltip placement="top" arrow title={tooltipContent}
      componentsProps={{
        tooltip: { sx: { bgcolor:'#1e293b', color:'#f1f5f9', border:'none', borderRadius:1.5, maxWidth:260, fontSize:12 } },
        arrow:   { sx: { color:'#1e293b' } }
      }}>
      <td style={{
        border: `1px solid ${s.border}`,
        background: s.bg,
        textAlign: 'center',
        padding: '6px 4px',
        minWidth: 58,
        cursor: 'default',
        transition: 'background 0.4s ease, border-color 0.4s ease',
        outline: isRunning ? `2px solid ${s.dot}` : 'none',
        outlineOffset: -2,
      }}>
        {cellContent()}
      </td>
    </MuiTooltip>
  );
}

/* ── Matrix Table ── */
function BacktestMatrix({ matrix, tickers, intervals }) {
  const thSx = {
    border: '1px solid #e2e8f0', padding: '7px 6px',
    background: '#f1f5f9', textAlign: 'center',
    fontSize: 11, fontWeight: 700, color: '#64748b',
    minWidth: 62, whiteSpace: 'nowrap',
  };
  const tdTickSx = {
    border: '1px solid #e2e8f0', padding: '6px 10px',
    fontFamily: MONO, fontWeight: 700, fontSize: 13, color: '#0f172a',
    background: '#f8fafc', position: 'sticky', left: 0, zIndex: 1,
    whiteSpace: 'nowrap',
  };

  return (
    <Box sx={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th style={{ ...thSx, textAlign:'left', minWidth:110, position:'sticky', left:0, zIndex:2 }}>
              Ticker
            </th>
            {intervals.map(iv => (
              <th key={iv} style={thSx}>{tfLabel(iv)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tickers.map((ticker, ri) => (
            <tr key={ticker} style={{ background: ri % 2 === 0 ? '#fff' : '#f8fafc' }}>
              <td style={tdTickSx}>{ticker}</td>
              {intervals.map(iv => (
                <BacktestCell key={iv} job={matrix[ticker]?.[iv] || null} ticker={ticker} interval={iv} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Box>
  );
}

/* ── Legend ── */
function MatrixLegend() {
  return (
    <Box sx={{ display:'flex', gap:2, flexWrap:'wrap', mt:1.5, alignItems:'center' }}>
      {[
        { label:'Pending (waiting)',  s:JOB_STYLE.pending },
        { label:'Running',            s:JOB_STYLE.running },
        { label:'Completed',          s:JOB_STYLE.done    },
        { label:'Error',              s:JOB_STYLE.error   },
        { label:'Not queued',         s:JOB_STYLE.empty   },
      ].map(({ label, s }) => (
        <Box key={label} sx={{ display:'flex', alignItems:'center', gap:0.75 }}>
          <Box sx={{ width:12, height:12, borderRadius:0.5, bgcolor:s.bg, border:`2px solid ${s.border}` }} />
          <Typography sx={{ fontSize:11, color:'text.secondary' }}>{label}</Typography>
        </Box>
      ))}
    </Box>
  );
}


export default function Backtest({ isActive }) {
  const { ticker, setTicker, interval, setInterval, assetNames, tfValues } = useAppCtx();
  const [liveLoad,  setLiveLoad]  = useState(false);
  const [debugLoading, setDebugLoading] = useState(false);
  const [debugResult,  setDebugResult]  = useState(null);
  const [error,     setError]     = useState('');
  const [msg,       setMsg]       = useState('');

  // ── Clear Cache state ──
  const [clearInfo, setClearInfo] = useState(null);

  // ── Backtest Queue (DB-backed, same pattern as Recompute Technicals) ──
  const [btAssetNames, setBtAssetNames] = useState([]);
  const [btTfValues,   setBtTfValues]   = useState([]);
  const [btMetaLoaded, setBtMetaLoaded] = useState(false);

  const [btMatrix,          setBtMatrix]          = useState({});
  const [btActiveJobs,      setBtActiveJobs]      = useState([]);
  const [btSessionDoneJobs, setBtSessionDoneJobs] = useState([]);
  const pollRef = useRef(null);

  const [btSelTickers,   setBtSelTickers]   = useState([]);
  const [btSelIntervals, setBtSelIntervals] = useState([]);

  const [btAllLoading,  setBtAllLoading]  = useState(false);
  const [btAllQueued,   setBtAllQueued]   = useState(null);
  const [btAllError,    setBtAllError]    = useState('');
  const [btCustLoading, setBtCustLoading] = useState(false);
  const [btCustQueued,  setBtCustQueued]  = useState(null);
  const [btCustError,   setBtCustError]   = useState('');
  const [btClearing,    setBtClearing]    = useState(false);
  const [btClearMsg,    setBtClearMsg]    = useState('');

  // Load assets + timeframes for backtest queue
  useEffect(() => {
    async function loadMeta() {
      try {
        const [aRes, tRes] = await Promise.all([fetch(API.assets), fetch(API.timeframes)]);
        const aData = await aRes.json();
        const tData = await tRes.json();
        if (aData.status === 'success') setBtAssetNames(aData.data.map(a => a.name));
        if (tData.status === 'success') {
          const sorted = [...(tData.data || [])].sort((a, b) => a.seconds - b.seconds);
          setBtTfValues(sorted.map(t => t.value));
        }
      } catch (e) { console.error('Failed to load assets/timeframes:', e); }
      finally { setBtMetaLoaded(true); }
    }
    loadMeta();
  }, []);

  useEffect(() => { if (btAssetNames.length > 0) setBtSelTickers([...btAssetNames]); }, [btAssetNames]);
  useEffect(() => { if (btTfValues.length > 0) setBtSelIntervals([...btTfValues]); }, [btTfValues]);

  // ── Polling ──
  const fetchBtStatus = useCallback(async () => {
    try {
      const res  = await fetch(API.backtestQueueStatus);
      if (!res.ok) {
        console.error('[backtest] status endpoint returned HTTP', res.status);
        return;
      }
      const data = await res.json();
      if (data.status === 'success') {
        const active = data.active_jobs || [];
        const done   = data.session_done_jobs || [];
        setBtActiveJobs(active);
        setBtSessionDoneJobs(done);
        const matrix = {};
        done.forEach(j =>   { matrix[j.ticker] = { ...(matrix[j.ticker] || {}), [j.interval]: j }; });
        active.forEach(j => { matrix[j.ticker] = { ...(matrix[j.ticker] || {}), [j.interval]: j }; });
        setBtMatrix(matrix);
      } else {
        console.error('[backtest] status endpoint error:', data.message);
      }
    } catch (e) {
      console.error('[backtest] status fetch failed:', e);
    }
  }, []);

  useEffect(() => {
    void fetchBtStatus();
    pollRef.current = window.setInterval(fetchBtStatus, POLL_MS);
    return () => window.clearInterval(pollRef.current);
  }, [fetchBtStatus]);

  const btNPending = btActiveJobs.filter(j => j.status === 'pending').length;
  const btNRunning = btActiveJobs.filter(j => j.status === 'running').length;
  const btNDone    = btSessionDoneJobs.filter(j => j.status === 'done').length;
  const btNErrors  = btSessionDoneJobs.filter(j => j.status === 'error').length;

  const allTickSel = btAssetNames.length > 0 && btSelTickers.length === btAssetNames.length;
  const allTfSel   = btTfValues.length > 0   && btSelIntervals.length === btTfValues.length;

  function toggleTicker(n)   { setBtSelTickers(p => p.includes(n) ? p.filter(x=>x!==n) : [...p,n]); setBtCustQueued(null); setBtCustError(''); }
  function toggleInterval(v) { setBtSelIntervals(p => p.includes(v) ? p.filter(x=>x!==v) : [...p,v]); setBtCustQueued(null); setBtCustError(''); }

  // ── Submit All ──
  async function submitBtAll() {
    setBtAllLoading(true); setBtAllError(''); setBtAllQueued(null);
    try {
      const now = new Date().toISOString();
      const optimistic = btAssetNames.flatMap(t => btTfValues.map(iv => ({
        id: `opt-${t}-${iv}`, ticker: t, interval: iv, status: 'pending',
        candles_total: 0, candles_done: 0, signals_found: 0, pct: 0, queued_at: now,
      })));
      setBtActiveJobs(prev => {
        const f = prev.filter(j => !optimistic.some(o => o.ticker === j.ticker && o.interval === j.interval));
        return [...f, ...optimistic];
      });
      setBtMatrix(prev => {
        const next = { ...prev };
        optimistic.forEach(j => { next[j.ticker] = { ...(next[j.ticker] || {}), [j.interval]: j }; });
        return next;
      });
      const r = await apiPost(API.backtestQueueAll, {});
      setBtAllQueued(r.enqueued ?? 0);
      void fetchBtStatus();
    } catch (err) { setBtAllError(err.message); void fetchBtStatus(); }
    finally { setBtAllLoading(false); }
  }

  // ── Submit Custom ──
  async function submitBtCustom() {
    if (!btSelTickers.length || !btSelIntervals.length) {
      setBtCustError('Select at least one ticker and one timeframe.'); return;
    }
    setBtCustLoading(true); setBtCustError(''); setBtCustQueued(null);
    try {
      const jobPairs = btSelTickers.flatMap(t => btSelIntervals.map(iv => ({ ticker: t, interval: iv })));
      const now = new Date().toISOString();
      const optimistic = jobPairs.map(({ ticker, interval }) => ({
        id: `opt-${ticker}-${interval}`, ticker, interval, status: 'pending',
        candles_total: 0, candles_done: 0, signals_found: 0, pct: 0, queued_at: now,
      }));
      setBtActiveJobs(prev => {
        const f = prev.filter(j => !optimistic.some(o => o.ticker === j.ticker && o.interval === j.interval));
        return [...f, ...optimistic];
      });
      setBtMatrix(prev => {
        const next = { ...prev };
        optimistic.forEach(j => { next[j.ticker] = { ...(next[j.ticker] || {}), [j.interval]: j }; });
        return next;
      });
      const r = await apiPost(API.backtestQueue, { jobs: jobPairs });
      if (r.enqueued === 0) { setBtCustError('All selected jobs are already pending or running.'); void fetchBtStatus(); }
      else { setBtCustQueued(r.enqueued); void fetchBtStatus(); }
    } catch (err) { setBtCustError(err.message); void fetchBtStatus(); }
    finally { setBtCustLoading(false); }
  }

  // ── Clear queue ──
  async function handleBtClear() {
    setBtClearing(true); setBtClearMsg('');
    try {
      const res  = await fetch(API.backtestQueueClear + '?mode=all', { method: 'DELETE' });
      const data = await res.json();
      setBtClearMsg(`Cleared ${data.deleted ?? 0} completed job${data.deleted !== 1 ? 's' : ''}`);
      void fetchBtStatus();
      setTimeout(() => setBtClearMsg(''), 3000);
    } catch { setBtClearMsg('Clear failed'); }
    finally { setBtClearing(false); }
  }

  // ── Utility actions ──
  async function processLive() {
    setLiveLoad(true); setError(''); setMsg('');
    try {
      const r = await apiPost(API.liveSignals, { limit: 100 });
      if (r.status === 'success') setMsg(`✓ ${r.candles_processed} candles processed — ${r.signals_generated} signals generated`);
      else setError(r.message || 'Live processing failed');
    } catch (e) { setError(e.message); }
    finally { setLiveLoad(false); }
  }

  async function clearCache() {
    if (!window.confirm(`Delete all backtest results for ${ticker} ${interval}?`)) return;
    setClearInfo(null);
    try {
      const r = await apiFetch(API.backtestResults, { method: 'DELETE', body: JSON.stringify({ ticker, chart_interval: interval }) });
      const deleted = r.deleted ?? 0;
      setClearInfo({ ticker, interval, deleted, ts: new Date().toLocaleTimeString() });
      setMsg(r.message || `Cache cleared: ${deleted} results deleted`);
    } catch (e) { setError(e.message); }
  }

  return (
    <Box sx={{ p: 3 }}>
      <PageHeader
        title="Backtesting"
        sub="Queue bulk backtests · process live signals · manage cache"
      />

      {msg   && <Alert type="success" onClose={() => setMsg('')}>{msg}</Alert>}
      {error && <Alert type="error"   onClose={() => setError('')}>{error}</Alert>}

      {/* ── BACKTEST QUEUE (DB-backed, like Recompute Technicals) ── */}
      <Card title="Backtest Queue" subtitle="Background queue — persists across restarts & browser close. Runs backtests in backend.">

        {/* Status counters */}
        <Box sx={{ display:'flex', gap:1.5, mb:2, flexWrap:'wrap', alignItems:'center' }}>
          {[
            { label:'Running',             val:btNRunning, ...JOB_STYLE.running },
            { label:'Pending (queued)',     val:btNPending, ...JOB_STYLE.pending },
            { label:'Completed (session)',  val:btNDone,    ...JOB_STYLE.done    },
            { label:'Errors',              val:btNErrors,  ...JOB_STYLE.error   },
          ].map(({ label, val, bg, border, text, dot }) => val > 0 && (
            <Paper key={label} variant="outlined" sx={{
              px:1.5, py:0.75, borderRadius:2,
              bgcolor: bg, borderColor: border,
              display:'flex', gap:1, alignItems:'center',
            }}>
              <Box sx={{ width:10, height:10, borderRadius:'50%', bgcolor:dot }} />
              <Typography sx={{ fontSize:17, fontFamily:MONO, fontWeight:800, color:text, lineHeight:1 }}>{val}</Typography>
              <Typography sx={{ fontSize:11, color:text, opacity:0.85 }}>{label}</Typography>
            </Paper>
          ))}
          {(btNDone > 0 || btNErrors > 0) && (
            <Box sx={{ ml:'auto', display:'flex', alignItems:'center', gap:1 }}>
              {btClearMsg && (
                <Typography sx={{ fontSize:12, color:'success.main', fontWeight:600 }}>{btClearMsg}</Typography>
              )}
              <Button size="small" variant="outlined" color="error"
                onClick={handleBtClear} disabled={btClearing}
                startIcon={btClearing ? <CircularProgress size={13} color="inherit" /> : null}
                sx={{ fontSize:11, height:30 }}>
                {btClearing ? 'Clearing…' : `Clear ${btNDone + btNErrors} completed`}
              </Button>
            </Box>
          )}
        </Box>

        {/* Progress Matrix */}
        {btAssetNames.length === 0 ? (
          <Typography color="text.secondary" sx={{ fontSize:13, py:2 }}>
            No assets configured. Add assets and timeframes first.
          </Typography>
        ) : (
          <>
            <BacktestMatrix matrix={btMatrix} tickers={btAssetNames} intervals={btTfValues} />
            <MatrixLegend />
          </>
        )}
      </Card>

      {/* ── Option 1: All × All ── */}
      <Card title="Option 1 — Run Backtest: All Tickers × All Timeframes" accent="amber" style={{ mt:0 }}>
        <Alert type="info" style={{ mb:2 }}>
          Queues <strong>all registered assets × all registered timeframes</strong>, runs in the background.
          Close the page and come back — progress is preserved.
        </Alert>
        <Box sx={{ display:'flex', gap:2, alignItems:'center', flexWrap:'wrap' }}>
          <Button variant="contained" color="warning" onClick={submitBtAll} disabled={btAllLoading}
            startIcon={btAllLoading ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />}
            sx={{ height:38 }}>
            {btAllLoading ? 'Queuing…' : 'Run Backtest All'}
          </Button>
          {btAllQueued !== null && (
            <Typography variant="body2" color="success.main" fontWeight={700}>
              ✓ {btAllQueued} job{btAllQueued !== 1 ? 's' : ''} queued
            </Typography>
          )}
        </Box>
        {btAllError && <Alert type="error" style={{ mt:1.5 }}>{btAllError}</Alert>}
      </Card>

      {/* ── Option 2: Choose tickers × timeframes ── */}
      <Card title="Option 2 — Run Backtest: Choose Tickers × Timeframes" style={{ mt:0 }}>
        <Alert type="info" style={{ mb:2 }}>
          Select from your registered tickers and timeframes. Runs in background — survives browser close.
        </Alert>

        {/* Ticker chips */}
        <Box sx={{ mb:2 }}>
          <Box sx={{ display:'flex', alignItems:'center', gap:1, mb:1 }}>
            <Typography variant="caption" fontWeight={700}
              sx={{ fontSize:11, textTransform:'uppercase', letterSpacing:'.06em', color:'text.secondary' }}>
              Tickers
            </Typography>
            <Button size="small" variant="text" sx={{ fontSize:10, py:0, minWidth:0, px:0.5 }}
              onClick={() => { setBtSelTickers(allTickSel ? [] : [...btAssetNames]); setBtCustQueued(null); setBtCustError(''); }}>
              {allTickSel ? 'Deselect all' : 'Select all'}
            </Button>
          </Box>
          <Box sx={{ display:'flex', gap:1, flexWrap:'wrap' }}>
            {btAssetNames.length === 0 ? (
              <Typography sx={{ fontSize:12, color:'text.disabled' }}>No assets configured yet.</Typography>
            ) : btAssetNames.map(name => (
              <Chip key={name} label={name} onClick={() => toggleTicker(name)}
                variant={btSelTickers.includes(name) ? 'filled' : 'outlined'}
                color={btSelTickers.includes(name) ? 'primary' : 'default'}
                sx={{ fontWeight:700, fontSize:12, cursor:'pointer', borderWidth:1.5 }} />
            ))}
          </Box>
        </Box>

        {/* Timeframe chips */}
        <Box sx={{ mb:2.5 }}>
          <Box sx={{ display:'flex', alignItems:'center', gap:1, mb:1 }}>
            <Typography variant="caption" fontWeight={700}
              sx={{ fontSize:11, textTransform:'uppercase', letterSpacing:'.06em', color:'text.secondary' }}>
              Timeframes
            </Typography>
            <Button size="small" variant="text" sx={{ fontSize:10, py:0, minWidth:0, px:0.5 }}
              onClick={() => { setBtSelIntervals(allTfSel ? [] : [...btTfValues]); setBtCustQueued(null); setBtCustError(''); }}>
              {allTfSel ? 'Deselect all' : 'Select all'}
            </Button>
          </Box>
          <Box sx={{ display:'flex', gap:1, flexWrap:'wrap' }}>
            {btTfValues.length === 0 ? (
              <Typography sx={{ fontSize:12, color:'text.disabled' }}>No timeframes configured yet.</Typography>
            ) : btTfValues.map(v => (
              <Chip key={v} label={v} onClick={() => toggleInterval(v)}
                variant={btSelIntervals.includes(v) ? 'filled' : 'outlined'}
                color={btSelIntervals.includes(v) ? 'primary' : 'default'}
                sx={{ fontWeight: btSelIntervals.includes(v) ? 700 : 400, fontSize:12, cursor:'pointer', borderWidth:1.5 }} />
            ))}
          </Box>
        </Box>

        <Box sx={{ display:'flex', alignItems:'center', gap:2, flexWrap:'wrap' }}>
          <Button variant="contained" color="primary" onClick={submitBtCustom}
            disabled={btCustLoading || !btSelTickers.length || !btSelIntervals.length}
            startIcon={btCustLoading ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />}
            sx={{ height:38 }}>
            {btCustLoading
              ? 'Queuing…'
              : `Queue ${btSelTickers.length * btSelIntervals.length} job${btSelTickers.length * btSelIntervals.length !== 1 ? 's' : ''}`}
          </Button>
          {btSelTickers.length > 0 && btSelIntervals.length > 0 && (
            <Typography variant="caption" color="text.secondary" sx={{ fontSize:12 }}>
              {btSelTickers.join(', ')} × {btSelIntervals.join(', ')}
            </Typography>
          )}
          {btCustQueued !== null && (
            <Typography variant="body2" color="success.main" fontWeight={700}>
              ✓ {btCustQueued} job{btCustQueued !== 1 ? 's' : ''} queued
            </Typography>
          )}
        </Box>
        {btCustError && <Alert type="error" style={{ mt:1.5 }}>{btCustError}</Alert>}
      </Card>

      {/* ── Tools: Process Live Signals · Debug · Clear Cache ── */}
      <Card title="Tools" subtitle="Process live signals, debug signal matching, and manage backtest cache" style={{ mt:0 }}>
        <Grid container spacing={2} sx={{ mb: 2.5 }}>
          <Grid item xs={6} sm={3}>
            <Typography variant="caption" fontWeight={700} sx={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em', color: 'text.secondary', display: 'block', mb: 0.75 }}>
              Asset
            </Typography>
            <Select fullWidth size="small" value={ticker} onChange={e => setTicker(e.target.value)} sx={selectSx}>
              {(assetNames.length ? assetNames : [ticker]).map(n => (
                <MenuItem key={n} value={n} sx={{ fontSize: 13 }}>{n}</MenuItem>
              ))}
            </Select>
          </Grid>
          <Grid item xs={6} sm={3}>
            <Typography variant="caption" fontWeight={700} sx={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em', color: 'text.secondary', display: 'block', mb: 0.75 }}>
              Interval
            </Typography>
            <Select fullWidth size="small" value={interval} onChange={e => setInterval(e.target.value)} sx={selectSx}>
              {(tfValues.length ? tfValues : INTERVALS).map(v => (
                <MenuItem key={v} value={v} sx={{ fontSize: 13 }}>{v}</MenuItem>
              ))}
            </Select>
          </Grid>
        </Grid>

        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
          <Button
            variant="contained"
            color="success"
            onClick={() => void processLive()}
            disabled={liveLoad}
            startIcon={liveLoad ? <CircularProgress size={16} color="inherit" /> : <AutorenewIcon />}
          >
            {liveLoad ? 'Processing…' : 'Process Live Signals'}
          </Button>
          <Button
            variant="outlined"
            color="error"
            onClick={() => void clearCache()}
            startIcon={<DeleteOutlineIcon />}
          >
            Clear Cache
          </Button>
          <Button
            variant="outlined"
            color="secondary"
            onClick={async () => {
              setDebugLoading(true); setDebugResult(null);
              try {
                const r = await fetch(`${API.backtest}/debug-signal`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ticker, chart_interval: interval }),
                }).then(r => r.json());
                setDebugResult(r);
              } catch (e) { setDebugResult({ status: 'error', message: e.message }); }
              finally { setDebugLoading(false); }
            }}
            disabled={debugLoading || !ticker}
          >
            {debugLoading ? 'Debugging…' : '🔍 Debug Signals'}
          </Button>
        </Box>
      </Card>

      {/* ── CLEAR CACHE INFO ── */}
      {clearInfo && (
        <Card title="Cache Cleared" style={{ mt:0 }}>
          <Box sx={{ display:'flex', gap:2, flexWrap:'wrap', alignItems:'center' }}>
            <Paper variant="outlined" sx={{ px:2, py:1.25, borderRadius:2, bgcolor:COLOR.green.bg, borderColor:COLOR.green.border, textAlign:'center', minWidth:100 }}>
              <Typography variant="caption" sx={{ fontSize:9, textTransform:'uppercase', letterSpacing:'.08em', fontWeight:700, color:COLOR.green.text, display:'block' }}>Deleted</Typography>
              <Typography fontWeight={800} sx={{ fontSize:22, color:COLOR.green.text, fontFamily:MONO }}>{clearInfo.deleted}</Typography>
            </Paper>
            <Box>
              <Typography sx={{ fontSize:13, fontWeight:600, color:'#0f172a' }}>
                {clearInfo.ticker} / {clearInfo.interval}
              </Typography>
              <Typography sx={{ fontSize:11, color:'text.secondary' }}>
                {clearInfo.deleted} backtest result{clearInfo.deleted !== 1 ? 's' : ''} removed at {clearInfo.ts}
              </Typography>
              <Typography sx={{ fontSize:11, color:'text.secondary' }}>
                Run a new backtest to regenerate results for this pair.
              </Typography>
            </Box>
          </Box>
        </Card>
      )}

      {/* ── DEBUG RESULT ── */}
      {debugResult && (
        <Card title="Signal Debug Report" subtitle={`${debugResult.ticker} / ${debugResult.chart_interval} — ${debugResult.total_candles_checked} candles checked`}>
          <Alert type="info" style={{ mb:2 }}>
            Debug scans the last 500 candles for <strong>{debugResult.ticker}/{debugResult.chart_interval}</strong>,
            checks divergence data, loads all trading rules, and tests them against a sample candle with divergence.
            This helps identify why signals are (or aren't) being generated.
          </Alert>

          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2 }}>
            {Object.entries(debugResult.divergence_counts || {}).map(([k, v]) => (
              <Box key={k} sx={{ bgcolor: k==='bullish'?'#f0fdf4':k==='bearish'?'#fef2f2':'#f8fafc',
                border: `1px solid ${k==='bullish'?'#86efac':k==='bearish'?'#fca5a5':'#e2e8f0'}`,
                borderRadius: 2, px: 2, py: 1, textAlign: 'center' }}>
                <Typography sx={{ fontSize: 10, textTransform: 'uppercase', fontWeight: 700,
                  color: k==='bullish'?'#15803d':k==='bearish'?'#dc2626':'#64748b' }}>{k}</Typography>
                <Typography sx={{ fontSize: 20, fontWeight: 800,
                  color: k==='bullish'?'#15803d':k==='bearish'?'#dc2626':'#64748b' }}>{v}</Typography>
              </Box>
            ))}
            <Box sx={{ bgcolor:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:2, px:2, py:1, textAlign:'center' }}>
              <Typography sx={{ fontSize:10, textTransform:'uppercase', fontWeight:700, color:'#64748b' }}>Rules loaded</Typography>
              <Typography sx={{ fontSize:20, fontWeight:800, color:'#1d4ed8' }}>{debugResult.rules_loaded}</Typography>
            </Box>
            <Box sx={{ bgcolor:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:2, px:2, py:1, textAlign:'center' }}>
              <Typography sx={{ fontSize:10, textTransform:'uppercase', fontWeight:700, color:'#64748b' }}>Null RSI</Typography>
              <Typography sx={{ fontSize:20, fontWeight:800, color: debugResult.null_rsi_count > 0 ? '#dc2626' : '#15803d' }}>{debugResult.null_rsi_count}</Typography>
            </Box>
            <Box sx={{ bgcolor:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:2, px:2, py:1, textAlign:'center' }}>
              <Typography sx={{ fontSize:10, textTransform:'uppercase', fontWeight:700, color:'#64748b' }}>Null ADX</Typography>
              <Typography sx={{ fontSize:20, fontWeight:800, color: debugResult.null_adx_count > 0 ? '#b45309' : '#15803d' }}>{debugResult.null_adx_count}</Typography>
            </Box>
            <Box sx={{ bgcolor:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:2, px:2, py:1, textAlign:'center' }}>
              <Typography sx={{ fontSize:10, textTransform:'uppercase', fontWeight:700, color:'#64748b' }}>Null BB</Typography>
              <Typography sx={{ fontSize:20, fontWeight:800, color: debugResult.null_bb_count > 0 ? '#b45309' : '#15803d' }}>{debugResult.null_bb_count}</Typography>
            </Box>
          </Box>
          {debugResult.sample_snapshot && (
            <Box sx={{ mb: 2 }}>
              <Typography sx={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'text.secondary', mb: 1 }}>
                Sample candle with divergence — {debugResult.sample_candle_ts}
              </Typography>
              <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                {Object.entries(debugResult.sample_snapshot).filter(([k]) => k !== 'candle_ts').map(([k, v]) => (
                  <Box key={k} sx={{ bgcolor:'#f1f5f9', borderRadius:1.5, px:1.5, py:0.75 }}>
                    <Typography sx={{ fontSize:10, color:'#64748b', fontWeight:600 }}>{k}</Typography>
                    <Typography sx={{ fontSize:12, fontFamily:"monospace", fontWeight:700,
                      color: v === null ? '#94a3b8' : '#0f172a' }}>{v === null ? '—' : String(v)}</Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          )}
          {debugResult.matched_rules?.length > 0 ? (
            <Box sx={{ bgcolor:'#f0fdf4', border:'1px solid #86efac', borderRadius:2, p:1.5, mb:2 }}>
              <Typography sx={{ fontSize:12, fontWeight:700, color:'#15803d', mb:0.5 }}>✓ Rules matched on sample candle:</Typography>
              {debugResult.matched_rules.map(r => (
                <Typography key={r.ruleset} sx={{ fontSize:12, color:'#15803d', fontFamily:'monospace' }}>
                  {r.ruleset} — {r.name} ({r.signal})
                </Typography>
              ))}
            </Box>
          ) : debugResult.sample_candle_ts && (
            <Box sx={{ bgcolor:'#fef2f2', border:'1px solid #fca5a5', borderRadius:2, p:1.5, mb:2 }}>
              <Typography sx={{ fontSize:12, fontWeight:700, color:'#dc2626', mb:0.5 }}>✗ No rules matched on sample candle. First failing condition per rule:</Typography>
              {Object.entries(debugResult.first_failing_condition_per_rule || {}).slice(0,5).map(([r, cond]) => (
                <Typography key={r} sx={{ fontSize:11, color:'#dc2626', fontFamily:'monospace', mb:0.25 }}>
                  {r}: {cond || 'unknown'}
                </Typography>
              ))}
            </Box>
          )}
          {!debugResult.sample_candle_ts && (
            <Box sx={{ bgcolor:'#fffbeb', border:'1px solid #fde68a', borderRadius:2, p:1.5 }}>
              <Typography sx={{ fontSize:13, fontWeight:700, color:'#b45309' }}>
                ⚠ No candles with bullish/bearish divergence found. Recompute Technicals has not populated divergence_data yet, or there are genuinely no divergences in this dataset.
              </Typography>
            </Box>
          )}
        </Card>
      )}
    </Box>
  );
}
