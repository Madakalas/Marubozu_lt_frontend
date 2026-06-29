import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  Box, Grid, Typography, Button, Paper, MenuItem, Select,
  CircularProgress, Chip, LinearProgress,
  Dialog, DialogTitle, DialogContent, DialogActions, Tooltip,
} from '@mui/material';
import SearchIcon        from '@mui/icons-material/Search';
import GridViewIcon      from '@mui/icons-material/GridView';
import AutorenewIcon     from '@mui/icons-material/Autorenew';
import RefreshIcon       from '@mui/icons-material/Refresh';
import WarningAmberIcon  from '@mui/icons-material/WarningAmber';
import CheckCircleIcon   from '@mui/icons-material/CheckCircle';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ErrorOutlineIcon  from '@mui/icons-material/ErrorOutline';
import CloseIcon         from '@mui/icons-material/Close';
import { useAppCtx }     from '../context/AppContext';
import { API, INTERVALS, apiPost } from '../api';
import { PageHeader, Card, Alert } from '../components/UI';
import { COLOR } from '../theme';

const selectSx  = { fontSize: 13, height: 38 };
const MONO      = "'JetBrains Mono','Fira Code',monospace";
const ALL_TFS   = ['2hour','4hour','8hour','12hour','1day','1week'];
const TF_LABEL  = { '2hour':'2H','4hour':'4H','8hour':'8H','12hour':'12H','1day':'1D','1week':'1W' };
const LEN_OPTS  = [
  { value:50,   label:'Last 50 candles'   },
  { value:100,  label:'Last 100 candles'  },
  { value:200,  label:'Last 200 candles'  },
  { value:300,  label:'Last 300 candles'  },
  { value:500,  label:'Last 500 candles'  },
  { value:1000, label:'Last 1000 candles' },
];

/* ── Matrix cell ─────────────────────────────────────── */
const tdBase = {
  padding: '8px 10px', border: '1px solid #e2e8f0',
  textAlign: 'center', verticalAlign: 'middle', minWidth: 94,
};
const thBase = {
  padding: '8px 12px', background: '#f7f9fc', border: '1px solid #e2e8f0',
  fontSize: 11, fontWeight: 700, letterSpacing: '.05em',
  textTransform: 'uppercase', color: '#475569',
  whiteSpace: 'nowrap', textAlign: 'center',
};

function MatrixCell({ cell, ticker, interval, onDetail }) {
  if (!cell) return <td style={tdBase} />;
  const { status, missing_count, expected, received } = cell;
  let bg, tc, icon, label;
  if (status === 'error') {
    bg='#fef2f2'; tc='#dc2626';
    icon=<ErrorOutlineIcon sx={{fontSize:14}}/>;
    label='Error';
  } else if (missing_count === 0) {
    bg='#f0fdf4'; tc='#15803d';
    icon=<CheckCircleIcon sx={{fontSize:14}}/>;
    label='OK';
  } else if (missing_count <= 5) {
    bg='#fffbeb'; tc='#b45309';
    icon=<WarningAmberIcon sx={{fontSize:14}}/>;
    label=`${missing_count} gap${missing_count>1?'s':''}`;
  } else {
    bg='#fef2f2'; tc='#dc2626';
    icon=<ErrorOutlineIcon sx={{fontSize:14}}/>;
    label=`${missing_count} gaps`;
  }
  const pct = expected > 0 ? Math.round((received/expected)*100) : 100;
  return (
    <td
      style={{...tdBase, background:bg, cursor: status!=='error'?'pointer':'default'}}
      onClick={() => status!=='error' && onDetail(ticker, interval, cell)}
    >
      <Box sx={{display:'flex',flexDirection:'column',alignItems:'center',gap:0.25}}>
        <Box sx={{display:'flex',alignItems:'center',gap:0.4,color:tc}}>
          {icon}
          <Typography sx={{fontSize:11,fontWeight:700,color:tc,fontFamily:MONO}}>{label}</Typography>
        </Box>
        <Typography sx={{fontSize:9,color:tc,opacity:0.7,fontFamily:MONO}}>{pct}% complete</Typography>
      </Box>
    </td>
  );
}

/* ── Detail dialog ───────────────────────────────────── */
function DetailDialog({ open, onClose, ticker, interval, cell }) {
  if (!cell) return null;
  const { missing_count, expected, received, missing_timestamps_pdt, from_time_pdt, to_time_pdt } = cell;
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{display:'flex',alignItems:'center',justifyContent:'space-between',pb:1}}>
        <Box>
          <Typography fontWeight={700} sx={{fontSize:15}}>{ticker} · {interval}</Typography>
          <Typography variant="caption" color="text.secondary">{from_time_pdt} → {to_time_pdt}</Typography>
        </Box>
        <Button size="small" onClick={onClose} sx={{minWidth:0,p:0.5}}><CloseIcon sx={{fontSize:18}}/></Button>
      </DialogTitle>
      <DialogContent dividers>
        <Grid container spacing={1.5} sx={{mb:2}}>
          {[
            {label:'Expected', value:expected,      color:COLOR.blue},
            {label:'Received', value:received,      color:received===expected?COLOR.green:COLOR.amber},
            {label:'Missing',  value:missing_count, color:missing_count===0?COLOR.green:COLOR.red},
          ].map(m=>(
            <Grid item xs={4} key={m.label}>
              <Paper variant="outlined" sx={{p:1.5,textAlign:'center',bgcolor:m.color.bg,borderColor:m.color.border,borderRadius:2}}>
                <Typography variant="caption" sx={{fontSize:9,textTransform:'uppercase',letterSpacing:'.08em',fontWeight:700,color:m.color.text,display:'block',mb:0.25}}>{m.label}</Typography>
                <Typography fontWeight={700} sx={{fontSize:20,color:m.color.text,fontFamily:MONO}}>{m.value?.toLocaleString()}</Typography>
              </Paper>
            </Grid>
          ))}
        </Grid>
        {missing_count===0
          ? <Alert type="success">No gaps — dataset is complete for this window.</Alert>
          : <>
              <Alert type="warning" style={{mb:1.5}}>{missing_count} missing candle{missing_count>1?'s':''} detected.</Alert>
              <Typography variant="caption" fontWeight={700} sx={{fontSize:10,textTransform:'uppercase',letterSpacing:'.06em',color:'text.secondary',display:'block',mb:1}}>
                Missing timestamps (PDT)
              </Typography>
              <Box sx={{maxHeight:200,overflow:'auto',display:'flex',flexWrap:'wrap',gap:0.75}}>
                {missing_timestamps_pdt?.map((ts,i)=>(
                  <Chip key={i} label={ts} size="small"
                    sx={{fontFamily:MONO,fontSize:11,bgcolor:COLOR.red.bg,color:COLOR.red.text,border:`1px solid ${COLOR.red.border}`}}
                  />
                ))}
              </Box>
            </>
        }
      </DialogContent>
      <DialogActions><Button onClick={onClose} size="small">Close</Button></DialogActions>
    </Dialog>
  );
}

/* ── Summary bar ─────────────────────────────────────── */
function SummaryBar({ matrix, tickers, timeframes }) {
  if (!matrix) return null;
  let ok=0, gap=0, err=0;
  for (const t of tickers) for (const tf of timeframes) {
    const c = matrix[t]?.[tf];
    if (!c) continue;
    if (c.status==='error') err++;
    else if (c.missing_count===0) ok++;
    else gap++;
  }
  const total = ok+gap+err;
  return (
    <Box sx={{display:'flex',gap:1.5,flexWrap:'wrap',mb:2.5}}>
      {[
        {label:'All clear',     count:ok,    color:COLOR.green},
        {label:'Has gaps',      count:gap,   color:COLOR.amber},
        {label:'Error',         count:err,   color:COLOR.red},
        {label:'Total checked', count:total, color:COLOR.blue},
      ].map(m=>(
        <Paper key={m.label} variant="outlined" sx={{px:2,py:1.25,borderRadius:2,bgcolor:m.color.bg,borderColor:m.color.border,minWidth:100,textAlign:'center'}}>
          <Typography variant="caption" sx={{fontSize:9,textTransform:'uppercase',letterSpacing:'.07em',fontWeight:700,color:m.color.text,display:'block'}}>{m.label}</Typography>
          <Typography fontWeight={800} sx={{fontSize:22,color:m.color.text,fontFamily:MONO,lineHeight:1.2}}>{m.count}</Typography>
        </Paper>
      ))}
    </Box>
  );
}

/* ─── Gap Analysis (Matrix) ─────────────────────────── */
export function GapAnalysis({ isActive }) {
  const { tfValues, timeframes: ctxTimeframes } = useAppCtx();
  const [selectedTfs, setSelectedTfs] = useState([]);
  const [mode,        setMode]        = useState('candles');
  const [length,      setLength]      = useState(100);
  const [fromDate,    setFromDate]    = useState('');
  const [toDate,      setToDate]      = useState('');
  const [loading,     setLoading]     = useState(false);
  const [result,      setResult]      = useState(null);
  const [error,       setError]       = useState('');
  const [detail,      setDetail]      = useState(null);
  const hasAutoRun = useRef(false);

  // Initialise selection from registered timeframes once they load
  useEffect(() => {
    if (tfValues.length > 0 && selectedTfs.length === 0) {
      setSelectedTfs([...tfValues]);
    }
  }, [tfValues]); // eslint-disable-line react-hooks/exhaustive-deps

  const tfLabel = tf => ctxTimeframes.find(t => t.value === tf)?.display_name || TF_LABEL[tf] || tf;

  const toggleTf = tf =>
    setSelectedTfs(prev => prev.includes(tf) ? prev.filter(x=>x!==tf) : [...prev, tf]);

  const run = useCallback(async () => {
    if (!selectedTfs.length) return;
    setLoading(true); setError(''); setResult(null);
    try {
      const payload = { timeframes: selectedTfs, mode };
      if (mode === 'candles') payload.length = length;
      if (mode === 'range') {
        if (!fromDate || !toDate) throw new Error('Select from/to dates');
        payload.from_datetime = fromDate + 'T00:00:00';
        payload.to_datetime = toDate + 'T23:59:59';
      }
      const res = await fetch(API.gapMatrix, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') throw new Error(data.message || `HTTP ${res.status}`);
      setResult(data);
    } catch(e) { setError(e.message); }
    finally { setLoading(false); }
  }, [selectedTfs, mode, length, fromDate, toDate]);

  // Auto-run scan when page first becomes active
  useEffect(() => {
    if (isActive === false) return;
    if (hasAutoRun.current) return;
    hasAutoRun.current = true;
    void run();
  }, [isActive, run]);

  return (
    <Box sx={{ p:3, maxWidth:1400, mx:'auto' }}>
      <PageHeader title="Gap Analysis" sub="Check all tickers × timeframes for missing candles in one view" />

      {/* Settings */}
      <Card title="Settings">
        <Grid container spacing={2} alignItems="flex-end">
          {/* Header row: label on left, controls on right */}
          <Grid item xs={12}>
            <Box sx={{ display:'flex', alignItems:'flex-end', justifyContent:'flex-start', gap:2, flexWrap:'wrap' }}>
              <Typography variant="caption" fontWeight={700} sx={{fontSize:11,textTransform:'uppercase',letterSpacing:'.06em',color:'text.secondary',display:'block'}}>
                Timeframes to check
              </Typography>

              <Box sx={{ display:'flex', gap:1.5, alignItems:'flex-end', flexWrap:'wrap', justifyContent:'flex-start' }}>
                <Box sx={{ minWidth: 140 }}>
                  <Typography variant="caption" fontWeight={700} sx={{fontSize:10.5,textTransform:'uppercase',letterSpacing:'.06em',color:'text.secondary',display:'block',mb:0.5}}>
                    Scope
                  </Typography>
                  <Select fullWidth size="small" value={mode} onChange={e=>setMode(e.target.value)} sx={selectSx}>
                    <MenuItem value="candles" sx={{fontSize:13}}>Candles</MenuItem>
                    <MenuItem value="range" sx={{fontSize:13}}>Date</MenuItem>
                    <MenuItem value="all" sx={{fontSize:13}}>All</MenuItem>
                  </Select>
                </Box>

                <Box sx={{ minWidth: 190 }}>
                  <Typography variant="caption" fontWeight={700} sx={{fontSize:10.5,textTransform:'uppercase',letterSpacing:'.06em',color:'text.secondary',display:'block',mb:0.5}}>
                    Candles
                  </Typography>
                  <Select
                    fullWidth
                    size="small"
                    value={length}
                    onChange={e=>setLength(e.target.value)}
                    sx={selectSx}
                    disabled={mode !== 'candles'}
                  >
                    {LEN_OPTS.map(o=>(
                      <MenuItem key={o.value} value={o.value} sx={{fontSize:13}}>{o.label}</MenuItem>
                    ))}
                  </Select>
                </Box>

                <Box sx={{ minWidth: 155 }}>
                  <Typography variant="caption" fontWeight={700} sx={{fontSize:10.5,textTransform:'uppercase',letterSpacing:'.06em',color:'text.secondary',display:'block',mb:0.5}}>
                    From
                  </Typography>
                  <input
                    type="date"
                    value={fromDate}
                    disabled={mode !== 'range'}
                    onChange={e=>setFromDate(e.target.value)}
                    style={{width:'100%',padding:'7px 12px',fontSize:13,border:'1px solid #e0e5ef',borderRadius:8,background: mode === 'range' ? '#fff' : '#f8fafc',color:'#0f172a',fontFamily:'inherit',height:38}}
                  />
                </Box>

                <Box sx={{ minWidth: 155 }}>
                  <Typography variant="caption" fontWeight={700} sx={{fontSize:10.5,textTransform:'uppercase',letterSpacing:'.06em',color:'text.secondary',display:'block',mb:0.5}}>
                    To
                  </Typography>
                  <input
                    type="date"
                    value={toDate}
                    disabled={mode !== 'range'}
                    onChange={e=>setToDate(e.target.value)}
                    style={{width:'100%',padding:'7px 12px',fontSize:13,border:'1px solid #e0e5ef',borderRadius:8,background: mode === 'range' ? '#fff' : '#f8fafc',color:'#0f172a',fontFamily:'inherit',height:38}}
                  />
                </Box>
              </Box>
            </Box>
          </Grid>

          {/* Chips row */}
          <Grid item xs={12}>
            <Box sx={{display:'flex',gap:1,flexWrap:'wrap', mt: 0.5}}>
              {(tfValues.length ? tfValues : Object.keys(TF_LABEL)).map(tf=>(
                <Chip key={tf} label={tfLabel(tf)}
                  onClick={()=>toggleTf(tf)}
                  variant={selectedTfs.includes(tf)?'filled':'outlined'}
                  color={selectedTfs.includes(tf)?'primary':'default'}
                  sx={{fontFamily:MONO,fontWeight:700,fontSize:12,cursor:'pointer'}}
                />
              ))}
            </Box>
          </Grid>

          <Grid item xs={12} sm={12} md={2}>
            <Button fullWidth variant="contained"
              onClick={() => void run()}
              disabled={loading || !selectedTfs.length}
              startIcon={loading ? <CircularProgress size={16} color="inherit"/> : <GridViewIcon/>}
              sx={{height:38}}
            >
              {loading ? 'Scanning…' : 'Run Matrix Scan'}
            </Button>
          </Grid>
        </Grid>
        {error && <Alert type="error" style={{mt:2}}>{error}</Alert>}
      </Card>

      {/* Results */}
      {result && (
        <>
          <SummaryBar matrix={result.matrix} tickers={result.tickers} timeframes={result.timeframes}/>

          <Paper variant="outlined" sx={{borderRadius:2,overflow:'hidden'}}>
            {/* Header */}
            <Box sx={{px:2.5,py:1.5,bgcolor:'grey.50',borderBottom:'1px solid',borderColor:'divider',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
              <Box>
                <Typography fontWeight={700} sx={{fontSize:14}}>
                  {result.tickers.length} tickers × {result.timeframes.length} timeframes
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {result.mode === 'candles'
                    ? `Last ${result.length} candles per cell`
                    : result.mode === 'range'
                      ? 'Date range per cell'
                      : 'All data per cell'
                  } · click any cell for details
                </Typography>
              </Box>
              <Box sx={{display:'flex',gap:1,alignItems:'center'}}>
                {result.total_missing > 0
                  ? <Chip label={`${result.total_missing} total gaps`} size="small"
                      sx={{bgcolor:COLOR.red.bg,color:COLOR.red.text,border:`1px solid ${COLOR.red.border}`,fontWeight:700}}/>
                  : <Chip label="All clear" size="small"
                      sx={{bgcolor:COLOR.green.bg,color:COLOR.green.text,border:`1px solid ${COLOR.green.border}`,fontWeight:700}}/>
                }
                <Button size="small" variant="outlined"
                  startIcon={<RefreshIcon sx={{fontSize:15}}/>}
                  onClick={() => void run()} disabled={loading} sx={{height:30,fontSize:12}}>
                  Re-run
                </Button>
              </Box>
            </Box>

            {/* Table */}
            <Box sx={{overflowX:'auto'}}>
              <table style={{width:'100%',borderCollapse:'collapse'}}>
                <thead>
                  <tr>
                    <th style={{...thBase,textAlign:'left',minWidth:110}}>Ticker</th>
                    {result.timeframes.map(tf=>(
                      <th key={tf} style={thBase}>
                        {tfLabel(tf)}<br/>
                        <span style={{fontSize:9,fontWeight:400,opacity:0.65}}>{tf}</span>
                      </th>
                    ))}
                    <th style={{...thBase,minWidth:80}}>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {result.tickers.map(ticker=>{
                    const row = result.matrix[ticker] || {};
                    const rowMissing = result.timeframes.reduce((s,tf)=>s+(row[tf]?.missing_count||0),0);
                    const rowOk     = result.timeframes.filter(tf=>row[tf]?.status==='ok').length;
                    return (
                      <tr key={ticker} style={{borderBottom:'1px solid #f1f5f9'}}>
                        <td style={{...tdBase,textAlign:'left',background:'#f7f9fc',fontFamily:MONO,fontWeight:700,fontSize:13}}>
                          {ticker}
                        </td>
                        {result.timeframes.map(tf=>(
                          <MatrixCell key={tf} cell={row[tf]} ticker={ticker} interval={tf}
                            onDetail={(t,i,c)=>setDetail({ticker:t,interval:i,cell:c})}/>
                        ))}
                        <td style={{...tdBase,background:rowMissing===0?COLOR.green.bg:COLOR.amber.bg}}>
                          <Typography sx={{fontSize:11,fontWeight:700,fontFamily:MONO,color:rowMissing===0?COLOR.green.text:COLOR.amber.text}}>
                            {rowOk}/{result.timeframes.length}
                          </Typography>
                          {rowMissing>0 && (
                            <Typography sx={{fontSize:9,fontFamily:MONO,color:COLOR.red.text}}>
                              {rowMissing} gaps
                            </Typography>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{background:'#f7f9fc',borderTop:'2px solid #e2e8f0'}}>
                    <td style={{...tdBase,fontWeight:700,fontSize:11,textTransform:'uppercase',letterSpacing:'.05em',color:'#64748b',textAlign:'left'}}>
                      Total gaps
                    </td>
                    {result.timeframes.map(tf=>{
                      const colMissing = result.tickers.reduce((s,t)=>s+(result.matrix[t]?.[tf]?.missing_count||0),0);
                      return (
                        <td key={tf} style={{...tdBase,background:colMissing===0?COLOR.green.bg:COLOR.red.bg}}>
                          <Typography sx={{fontSize:12,fontWeight:700,fontFamily:MONO,color:colMissing===0?COLOR.green.text:COLOR.red.text}}>
                            {colMissing===0?'✓':colMissing}
                          </Typography>
                        </td>
                      );
                    })}
                    <td style={{...tdBase,background:result.total_missing===0?COLOR.green.bg:COLOR.red.bg}}>
                      <Typography sx={{fontSize:12,fontWeight:800,fontFamily:MONO,color:result.total_missing===0?COLOR.green.text:COLOR.red.text}}>
                        {result.total_missing===0?'✓ 0':result.total_missing}
                      </Typography>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </Box>
          </Paper>

          {/* Legend */}
          <Box sx={{display:'flex',gap:2,mt:1.5,flexWrap:'wrap'}}>
            {[
              {icon:<CheckCircleIcon sx={{fontSize:14}}/>,      label:'No gaps',  color:COLOR.green},
              {icon:<WarningAmberIcon sx={{fontSize:14}}/>,     label:'1–5 gaps', color:COLOR.amber},
              {icon:<ErrorOutlineIcon sx={{fontSize:14}}/>,     label:'6+ gaps',  color:COLOR.red},
            ].map(l=>(
              <Box key={l.label} sx={{display:'flex',alignItems:'center',gap:0.5,color:l.color.text}}>
                {l.icon}
                <Typography variant="caption" sx={{fontSize:11,color:l.color.text}}>{l.label}</Typography>
              </Box>
            ))}
            <Typography variant="caption" sx={{fontSize:11,color:'text.disabled',ml:1}}>
              · Click any cell to see missing timestamps
            </Typography>
          </Box>
        </>
      )}

      {/* Detail dialog */}
      <DetailDialog open={!!detail} onClose={()=>setDetail(null)}
        ticker={detail?.ticker} interval={detail?.interval} cell={detail?.cell}/>
    </Box>
  );
}

/* ─── Recompute Technicals — DB-backed matrix ─────── */
const POLL_MS = 2000;

// TF label map built dynamically from tfValues, fallback to short abbrevs
function tfLabel(iv) {
  const map = {
    '1min':'1m','5min':'5m','15min':'15m','30min':'30m',
    '1hour':'1h','2hour':'2h','4hour':'4h','8hour':'8h',
    '12hour':'12h','1day':'1D','1week':'1W',
  };
  return map[iv] || iv;
}

// ── Cell status styles — clear distinct colours for every state ──
const JOB_STYLE = {
  pending: { bg:'#fef9c3', border:'#fde047', text:'#854d0e', dot:'#eab308' }, // amber/yellow
  running: { bg:'#dbeafe', border:'#60a5fa', text:'#1e40af', dot:'#3b82f6' }, // blue
  done:    { bg:'#dcfce7', border:'#4ade80', text:'#166534', dot:'#22c55e' }, // green
  error:   { bg:'#fee2e2', border:'#f87171', text:'#991b1b', dot:'#ef4444' }, // red
  empty:   { bg:'#f8fafc', border:'#e2e8f0', text:'#94a3b8', dot:'#e2e8f0' }, // grey
};

/* ── Matrix Cell ── */
function RecomputeCell({ job, ticker, interval }) {
  const s         = JOB_STYLE[job?.status || 'empty'];
  const isRunning = job?.status === 'running';
  const isPending = job?.status === 'pending';
  const isDone    = job?.status === 'done';
  const isError   = job?.status === 'error';

  // What to show inside the cell
  const cellContent = () => {
    if (isRunning) {
      if (job.rows_total > 0) {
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
      return <CircularProgress size={12} sx={{ color:'#3b82f6' }} />;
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
    if (isDone)  return <Typography sx={{ fontSize:12, color:s.text, fontWeight:800 }}>✓</Typography>;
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
      {job.rows_total > 0 && (
        <Typography sx={{ fontSize:11 }}>
          {job.rows_done.toLocaleString()} / {job.rows_total.toLocaleString()} rows ({job.pct}%)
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
    <Tooltip placement="top" arrow title={tooltipContent}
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
    </Tooltip>
  );
}

/* ── Matrix Table ── */
function RecomputeMatrix({ matrix, tickers, intervals }) {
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
                <RecomputeCell key={iv} job={matrix[ticker]?.[iv] || null} ticker={ticker} interval={iv} />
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

/* ── Main Component ── */
export function RecomputeTechnicals() {
  // ── Fetch assets + timeframes DIRECTLY from API (same pattern as DataAnalysis) ──
  // This avoids AppContext race conditions — we own our own loading state.
  const [assetNames, setAssetNames] = useState([]);
  const [tfValues,   setTfValues]   = useState([]);
  const [metaLoaded, setMetaLoaded] = useState(false);

  useEffect(() => {
    async function loadMeta() {
      try {
        const [aRes, tRes] = await Promise.all([
          fetch(API.assets),
          fetch(API.timeframes),
        ]);
        const aData = await aRes.json();
        const tData = await tRes.json();
        if (aData.status === 'success') {
          setAssetNames(aData.data.map(a => a.name));
        }
        if (tData.status === 'success') {
          // Sort by seconds ascending (smallest timeframe first)
          const sorted = [...(tData.data || [])].sort((a, b) => a.seconds - b.seconds);
          setTfValues(sorted.map(t => t.value));
        }
      } catch (e) {
        console.error('Failed to load assets/timeframes:', e);
      } finally {
        setMetaLoaded(true);
      }
    }
    loadMeta();
  }, []);

  // ── Queue state (DB via polling) ──
  const [matrix,          setMatrix]          = useState({});
  const [activeJobs,      setActiveJobs]      = useState([]);
  const [sessionDoneJobs, setSessionDoneJobs] = useState([]);
  const pollRef = useRef(null);

  // ── Selection (Option 2) — pre-select all once meta loads ──
  const [selTickers,   setSelTickers]   = useState([]);
  const [selIntervals, setSelIntervals] = useState([]);

  useEffect(() => {
    if (assetNames.length > 0) setSelTickers([...assetNames]);
  }, [assetNames]);
  useEffect(() => {
    if (tfValues.length > 0) setSelIntervals([...tfValues]);
  }, [tfValues]);

  // ── Submission state ──
  const [allLoading,  setAllLoading]  = useState(false);
  const [allQueued,   setAllQueued]   = useState(null);
  const [allError,    setAllError]    = useState('');
  const [custLoading, setCustLoading] = useState(false);
  const [custQueued,  setCustQueued]  = useState(null);
  const [custError,   setCustError]   = useState('');

  // ── Clear state ──
  const [clearing,    setClearing]    = useState(false);
  const [clearMsg,    setClearMsg]    = useState('');

  // ── Polling ──
  const fetchStatus = useCallback(async () => {
    try {
      const res  = await fetch(API.recomputeStatus);
      if (!res.ok) {
        console.error('[recompute] status endpoint returned HTTP', res.status);
        return;
      }
      const data = await res.json();
      if (data.status === 'success') {
        const activeJobs      = data.active_jobs       || [];
        const sessionDoneJobs = data.session_done_jobs || [];

        setActiveJobs(activeJobs);
        setSessionDoneJobs(sessionDoneJobs);

        // Build matrix: active jobs ALWAYS win over done jobs for the same cell.
        // This ensures a re-queued job shows as pending/running, not still-green.
        const matrix = {};
        // First layer: done jobs (lower priority)
        sessionDoneJobs.forEach(j => {
          matrix[j.ticker] = { ...(matrix[j.ticker] || {}), [j.interval]: j };
        });
        // Second layer: active jobs overwrite (higher priority)
        activeJobs.forEach(j => {
          matrix[j.ticker] = { ...(matrix[j.ticker] || {}), [j.interval]: j };
        });

        setMatrix(matrix);
      } else {
        console.error('[recompute] status endpoint error:', data.message);
      }
    } catch (e) {
      console.error('[recompute] status fetch failed:', e);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
    pollRef.current = setInterval(fetchStatus, POLL_MS);
    return () => clearInterval(pollRef.current);
  }, [fetchStatus]);

  // ── Matrix dimensions: STRICTLY from API assets/timeframes — never from DB job data ──
  const matrixTickers   = assetNames;   // registered assets only
  const matrixIntervals = tfValues;     // registered timeframes only, sorted by seconds

  // ── Counters ──
  const allJobs  = [...activeJobs, ...sessionDoneJobs];
  const nPending = activeJobs.filter(j => j.status === 'pending').length;
  const nRunning = activeJobs.filter(j => j.status === 'running').length;
  const nDone    = sessionDoneJobs.filter(j => j.status === 'done').length;
  const nErrors  = sessionDoneJobs.filter(j => j.status === 'error').length;

  // ── Selection helpers ──
  const allTickSel = assetNames.length > 0 && selTickers.length === assetNames.length;
  const allTfSel   = tfValues.length > 0   && selIntervals.length === tfValues.length;

  function toggleTicker(n)   { setSelTickers(p => p.includes(n) ? p.filter(x=>x!==n) : [...p,n]); setCustQueued(null); setCustError(''); }
  function toggleInterval(v) { setSelIntervals(p => p.includes(v) ? p.filter(x=>x!==v) : [...p,v]); setCustQueued(null); setCustError(''); }

  // ── Submit All ──
  async function submitAll() {
    setAllLoading(true); setAllError(''); setAllQueued(null);
    try {
      // Optimistic update: immediately show all registered pairs as pending
      const now = new Date().toISOString();
      const optimisticJobs = assetNames.flatMap(ticker =>
        tfValues.map(interval => ({
          id:          `optimistic-${ticker}-${interval}`,
          serial_no:   null,
          ticker,
          interval,
          status:      'pending',
          rows_total:  0,
          rows_done:   0,
          pct:         0,
          error_msg:   null,
          queued_at:   now,
          started_at:  null,
          finished_at: null,
        }))
      );

      // Always overwrite matrix cells — even green (done) cells must turn yellow
      // when re-queued, so no guard conditions here
      setActiveJobs(prev => {
        const filtered = prev.filter(j =>
          !optimisticJobs.some(o => o.ticker === j.ticker && o.interval === j.interval)
        );
        return [...filtered, ...optimisticJobs];
      });
      setMatrix(prev => {
        const next = { ...prev };
        optimisticJobs.forEach(j => {
          next[j.ticker] = { ...(next[j.ticker] || {}), [j.interval]: j };
        });
        return next;
      });

      const r = await apiPost(API.recomputeAll, {});
      setAllQueued(r.enqueued ?? 0);
      void fetchStatus();
    } catch (err) {
      setAllError(err.message);
      void fetchStatus();
    } finally {
      setAllLoading(false);
    }
  }

  // ── Submit Custom ──
  async function submitCustom() {
    if (!selTickers.length || !selIntervals.length) {
      setCustError('Select at least one ticker and one timeframe.');
      return;
    }
    setCustLoading(true); setCustError(''); setCustQueued(null);
    try {
      const jobPairs = selTickers.flatMap(t =>
        selIntervals.map(iv => ({ ticker: t, interval: iv }))
      );

      // ── Optimistic update: immediately show all selected pairs as 'pending'
      // in the matrix so the UI reflects yellow "wait" state right away,
      // before the first poll comes back (which may already show them as running).
      const now = new Date().toISOString();
      const optimisticJobs = jobPairs.map(({ ticker, interval }) => ({
        id:          `optimistic-${ticker}-${interval}`,
        serial_no:   null,
        ticker,
        interval,
        status:      'pending',
        rows_total:  0,
        rows_done:   0,
        pct:         0,
        error_msg:   null,
        queued_at:   now,
        started_at:  null,
        finished_at: null,
      }));

      // Merge into activeJobs and matrix immediately
      // Always overwrite matrix cells — even green (done) cells must turn yellow
      // when re-queued, so no guard conditions here
      setActiveJobs(prev => {
        const filtered = prev.filter(j =>
          !optimisticJobs.some(o => o.ticker === j.ticker && o.interval === j.interval)
        );
        return [...filtered, ...optimisticJobs];
      });
      setMatrix(prev => {
        const next = { ...prev };
        optimisticJobs.forEach(j => {
          next[j.ticker] = { ...(next[j.ticker] || {}), [j.interval]: j };
        });
        return next;
      });

      // Now actually send to backend
      const r = await apiPost(API.recompute, { jobs: jobPairs });
      if (r.enqueued === 0) {
        setCustError('All selected jobs are already pending or running.');
        // Revert optimistic update — fetch real state
        void fetchStatus();
      } else {
        setCustQueued(r.enqueued);
        // Fetch real state to replace optimistic entries with actual DB rows
        void fetchStatus();
      }
    } catch (err) {
      setCustError(err.message);
      void fetchStatus(); // revert on error too
    } finally {
      setCustLoading(false);
    }
  }

  // ── Clear ──
  async function handleClear() {
    setClearing(true); setClearMsg('');
    try {
      const res  = await fetch(API.recomputeClear + '?mode=all', { method: 'DELETE' });
      const data = await res.json();
      setClearMsg(`Cleared ${data.deleted ?? 0} completed job${data.deleted !== 1 ? 's' : ''}`);
      void fetchStatus();
      setTimeout(() => setClearMsg(''), 3000);
    } catch { setClearMsg('Clear failed'); }
    finally { setClearing(false); }
  }

  return (
    <Box sx={{ p:3, maxWidth:1200 }}>
      <PageHeader
        title="Recompute Technicals"
        sub="Background queue — persists across restarts. Tickers & timeframes from Assets & Timeframes settings."
      />

      {/* ── Status counters ── */}
      <Box sx={{ display:'flex', gap:1.5, mb:2, flexWrap:'wrap', alignItems:'center' }}>
        {[
          { label:'Running',          val:nRunning, ...JOB_STYLE.running },
          { label:'Pending (queued)', val:nPending, ...JOB_STYLE.pending },
          { label:'Completed (session)', val:nDone, ...JOB_STYLE.done   },
          { label:'Errors',           val:nErrors,  ...JOB_STYLE.error  },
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

        {/* Clear button — only show when there are done/error jobs */}
        {(nDone > 0 || nErrors > 0) && (
          <Box sx={{ ml:'auto', display:'flex', alignItems:'center', gap:1 }}>
            {clearMsg && (
              <Typography sx={{ fontSize:12, color:'success.main', fontWeight:600 }}>{clearMsg}</Typography>
            )}
            <Button
              size="small" variant="outlined" color="error"
              onClick={handleClear} disabled={clearing}
              startIcon={clearing ? <CircularProgress size={13} color="inherit" /> : null}
              sx={{ fontSize:11, height:30 }}
            >
              {clearing ? 'Clearing…' : `Clear ${nDone + nErrors} completed`}
            </Button>
          </Box>
        )}
      </Box>

      {/* ── Progress Matrix ── */}
      <Card title="Progress Matrix" subtitle={
        allJobs.length === 0
          ? 'No jobs yet — use options below to queue'
          : `${nRunning > 0 ? `${nRunning} running · ` : ''}${nPending} pending · ${nDone} completed this session · updates every 2s`
      }>
        {matrixTickers.length === 0 ? (
          <Typography color="text.secondary" sx={{ fontSize:13, py:2 }}>
            No assets configured. Add assets and timeframes first.
          </Typography>
        ) : (
          <>
            <RecomputeMatrix
              matrix={matrix}
              tickers={matrixTickers}
              intervals={matrixIntervals}
            />
            <MatrixLegend />
          </>
        )}
      </Card>

      {/* ── Option 1: All × All ── */}
      <Card title="Option 1 — All Tickers × All Timeframes" accent="amber" style={{ mt:2 }}>
        <Alert type="info" style={{ mb:2 }}>
          Queues <strong>all registered assets × all registered timeframes</strong> (from Assets &amp; Timeframes settings),
          ordered from smallest to largest timeframe per ticker. Only pairs with existing data are queued.
        </Alert>
        <Box sx={{ display:'flex', gap:2, alignItems:'center', flexWrap:'wrap' }}>
          <Button variant="contained" color="warning" onClick={submitAll} disabled={allLoading}
            startIcon={allLoading ? <CircularProgress size={16} color="inherit" /> : <AutorenewIcon />}
            sx={{ height:38 }}>
            {allLoading ? 'Queuing…' : 'Recompute All'}
          </Button>
          {allQueued !== null && (
            <Typography variant="body2" color="success.main" fontWeight={700}>
              ✓ {allQueued} job{allQueued !== 1 ? 's' : ''} queued
            </Typography>
          )}
        </Box>
        {allError && <Alert type="error" style={{ mt:1.5 }}>{allError}</Alert>}
      </Card>

      {/* ── Option 2: Choose tickers × timeframes ── */}
      <Card title="Option 2 — Choose Tickers × Timeframes" style={{ mt:2 }}>
        <Alert type="info" style={{ mb:2 }}>
          Select from your registered tickers and timeframes. Unregistered combinations are automatically ignored.
        </Alert>

        {/* Ticker chips */}
        <Box sx={{ mb:2 }}>
          <Box sx={{ display:'flex', alignItems:'center', gap:1, mb:1 }}>
            <Typography variant="caption" fontWeight={700}
              sx={{ fontSize:11, textTransform:'uppercase', letterSpacing:'.06em', color:'text.secondary' }}>
              Tickers
            </Typography>
            <Button size="small" variant="text" sx={{ fontSize:10, py:0, minWidth:0, px:0.5 }}
              onClick={() => { setSelTickers(allTickSel ? [] : [...assetNames]); setCustQueued(null); setCustError(''); }}>
              {allTickSel ? 'Deselect all' : 'Select all'}
            </Button>
          </Box>
          <Box sx={{ display:'flex', gap:1, flexWrap:'wrap' }}>
            {assetNames.length === 0 ? (
              <Typography sx={{ fontSize:12, color:'text.disabled' }}>No assets configured yet.</Typography>
            ) : assetNames.map(name => (
              <Chip key={name} label={name} onClick={() => toggleTicker(name)}
                variant={selTickers.includes(name) ? 'filled' : 'outlined'}
                color={selTickers.includes(name) ? 'primary' : 'default'}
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
              onClick={() => { setSelIntervals(allTfSel ? [] : [...tfValues]); setCustQueued(null); setCustError(''); }}>
              {allTfSel ? 'Deselect all' : 'Select all'}
            </Button>
          </Box>
          <Box sx={{ display:'flex', gap:1, flexWrap:'wrap' }}>
            {tfValues.length === 0 ? (
              <Typography sx={{ fontSize:12, color:'text.disabled' }}>No timeframes configured yet.</Typography>
            ) : tfValues.map(v => (
              <Chip key={v} label={v} onClick={() => toggleInterval(v)}
                variant={selIntervals.includes(v) ? 'filled' : 'outlined'}
                color={selIntervals.includes(v) ? 'primary' : 'default'}
                sx={{ fontWeight: selIntervals.includes(v) ? 700 : 400, fontSize:12, cursor:'pointer', borderWidth:1.5 }} />
            ))}
          </Box>
        </Box>

        {/* Summary + button */}
        <Box sx={{ display:'flex', alignItems:'center', gap:2, flexWrap:'wrap' }}>
          <Button variant="contained" color="primary" onClick={submitCustom}
            disabled={custLoading || !selTickers.length || !selIntervals.length}
            startIcon={custLoading ? <CircularProgress size={16} color="inherit" /> : <AutorenewIcon />}
            sx={{ height:38 }}>
            {custLoading
              ? 'Queuing…'
              : `Queue ${selTickers.length * selIntervals.length} job${selTickers.length * selIntervals.length !== 1 ? 's' : ''}`}
          </Button>
          {selTickers.length > 0 && selIntervals.length > 0 && (
            <Typography variant="caption" color="text.secondary" sx={{ fontSize:12 }}>
              {selTickers.join(', ')} × {selIntervals.join(', ')}
            </Typography>
          )}
          {custQueued !== null && (
            <Typography variant="body2" color="success.main" fontWeight={700}>
              ✓ {custQueued} job{custQueued !== 1 ? 's' : ''} queued
            </Typography>
          )}
        </Box>
        {custError && <Alert type="error" style={{ mt:1.5 }}>{custError}</Alert>}
      </Card>
    </Box>
  );
}


/* ─── Unprocessed Monitor ──────────────────────────── */
export function UnprocessedMonitor() {
  const [count, setCount] = useState(null);
  const [last,  setLast]  = useState(null);
  const [error, setError] = useState('');
  const [cd,    setCd]    = useState(10);

  const fetch_ = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(API.unprocessed);
      const data = await res.json();
      if (data.status === 'success') { setCount(data.unprocessed_count); setLast(new Date()); setCd(10); }
      else throw new Error(data.message);
    } catch (e) { setError(e.message); }
  }, []);

  useEffect(() => {
    void fetch_();
    const ri = setInterval(fetch_, 10000);
    const ci = setInterval(() => setCd(c => c <= 0 ? 10 : c - 1), 1000);
    return () => { clearInterval(ri); clearInterval(ci); };
  }, [fetch_]);

  const c = count == null ? COLOR.blue : count <= 10 ? COLOR.green : count <= 100 ? COLOR.amber : COLOR.red;
  const statusLabel = count == null ? '—' : count <= 10 ? 'Healthy' : count <= 100 ? 'Warning' : 'Critical';
  const StatusIcon = count == null ? null : count <= 10 ? CheckCircleOutlineIcon : count <= 100 ? WarningAmberIcon : ErrorOutlineIcon;

  return (
    <Box sx={{ p: 3, maxWidth: 800 }}>
      <PageHeader
        title="System Monitor"
        sub="Real-time unprocessed row counter — auto-refreshes every 10 seconds"
      />

      <Grid container spacing={2.5}>
        {/* Main counter */}
        <Grid item xs={12} sm={7}>
          <Paper
            variant="outlined"
            sx={{ p: 3, borderRadius: 2, bgcolor: c.bg, borderColor: c.border }}
          >
            <Typography variant="caption" sx={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', fontWeight: 700, color: c.text, opacity: 0.75, display: 'block', mb: 0.5 }}>
              Unprocessed rows
            </Typography>
            <Typography
              sx={{
                fontSize: 64,
                fontWeight: 800,
                color: c.text,
                fontFamily: "'JetBrains Mono',monospace",
                fontVariantNumeric: 'tabular-nums',
                lineHeight: 1,
                mb: 1,
              }}
            >
              {count !== null ? count.toLocaleString() : '—'}
            </Typography>
            <Typography variant="caption" sx={{ color: c.text, opacity: 0.65, display: 'block', mb: 2 }}>
              {error ? `Error: ${error}` : last ? `Updated ${last.toLocaleTimeString()}` : 'Fetching…'}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Button
                size="small"
                variant="outlined"
                onClick={() => void fetch_()}
                startIcon={<RefreshIcon sx={{ fontSize: 16 }} />}
                sx={{ borderColor: c.border, color: c.text, '&:hover': { borderColor: c.text, bgcolor: 'transparent' } }}
              >
                Refresh
              </Button>
              <Typography variant="caption" sx={{ color: c.text, opacity: 0.6 }}>
                Auto-refresh in {cd}s
              </Typography>
            </Box>
            <LinearProgress
              variant="determinate"
              value={((10 - cd) / 10) * 100}
              sx={{ mt: 2, borderRadius: 99, height: 3, bgcolor: `${c.border}`, '& .MuiLinearProgress-bar': { bgcolor: c.mid || c.text } }}
            />
          </Paper>
        </Grid>

        {/* Status sidebar */}
        <Grid item xs={12} sm={5}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {/* Current status */}
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Typography variant="caption" sx={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.08em', fontWeight: 700, color: 'text.secondary', display: 'block', mb: 1 }}>
                Current status
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                {StatusIcon && <StatusIcon sx={{ color: c.text, fontSize: 22 }} />}
                <Typography variant="h6" fontWeight={700} sx={{ color: c.text }}>
                  {statusLabel}
                </Typography>
              </Box>
            </Paper>

            {/* Status guide */}
            {[
              { label: 'Healthy',  range: '0–10 rows',   color: COLOR.green  },
              { label: 'Warning',  range: '11–100 rows', color: COLOR.amber  },
              { label: 'Critical', range: '100+ rows',   color: COLOR.red    },
            ].map(({ label, range, color }) => (
              <Paper
                key={label}
                variant="outlined"
                sx={{ px: 2, py: 1.25, borderRadius: 2, bgcolor: color.bg, borderColor: color.border, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <Typography fontWeight={600} sx={{ fontSize: 13, color: color.text }}>{label}</Typography>
                <Typography variant="caption" sx={{ fontSize: 11, color: color.text, opacity: 0.75 }}>{range}</Typography>
              </Paper>
            ))}
          </Box>
        </Grid>
      </Grid>
    </Box>
  );
}

/* ─── CSV Upload Settings ────────────────────────── */
export function CsvSettings() {
  // ── Fetch assets + timeframes DIRECTLY from API (same pattern as DataAnalysis) ──
  const [assetNames,   setAssetNames]   = useState([]);
  const [tfValues,     setTfValues]     = useState([]);
  const [metaLoaded,   setMetaLoaded]   = useState(false);

  useEffect(() => {
    async function loadMeta() {
      try {
        const [aRes, tRes] = await Promise.all([
          fetch(API.assets),
          fetch(API.timeframes),
        ]);
        const aData = await aRes.json();
        const tData = await tRes.json();
        if (aData.status === 'success') {
          setAssetNames(aData.data.map(a => a.name));
        }
        if (tData.status === 'success') {
          const sorted = [...(tData.data || [])].sort((a, b) => a.seconds - b.seconds);
          setTfValues(sorted.map(t => t.value));
        }
      } catch (e) {
        console.error('Failed to load assets/timeframes:', e);
      } finally {
        setMetaLoaded(true);
      }
    }
    loadMeta();
  }, []);

  // ── Settings state ──
  const [startDates, setStartDates] = useState({});
  const [loading,    setLoading]    = useState(true);
  const [saving,     setSaving]     = useState(false);
  const [saved,      setSaved]      = useState(false);
  const [error,      setError]      = useState('');

  // Load csv_upload_settings.json via API
  useEffect(() => {
    (async () => {
      try {
        const res  = await fetch(API.csvSettings);
        const data = await res.json();
        if (data.status === 'success') {
          setStartDates(data.settings?.start_dates || {});
        }
      } catch {
        setError('Could not load csv_upload_settings.json from server');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  function handleDateChange(ticker, interval, value) {
    setStartDates(prev => ({
      ...prev,
      [ticker]: { ...(prev[ticker] || {}), [interval]: value },
    }));
    setSaved(false);
  }

  async function handleSave() {
    setSaving(true); setError(''); setSaved(false);
    try {
      const res = await fetch(API.csvSettings, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ start_dates: startDates }),
      });
      const data = await res.json();
      if (data.status === 'success') {
        setStartDates(data.settings?.start_dates || {});
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      } else {
        setError(data.message || 'Save failed');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  // Rows = registered assets only (from API, same as Assets page)
  // Cols = registered timeframes only (from API, same as Timeframes page)
  // Never use hardcoded lists
  const displayTickers   = assetNames;
  const displayIntervals = tfValues;

  const isReady = metaLoaded && !loading;

  return (
    <Box sx={{ p: 3, maxWidth: 950 }}>
      <PageHeader
        title="CSV Upload Settings"
        sub="Per-ticker × per-timeframe start dates — rows before the configured date are skipped on CSV upload"
      />

      <Card title="Start Date Filter — Ticker × Timeframe">
        <Alert type="info" style={{ mb: 2.5 }}>
          Rows = your registered <strong>Assets</strong>. Columns = your registered <strong>Timeframes</strong>.
          Both load dynamically — add/remove via the Assets &amp; Timeframes pages and refresh.
          Leave blank to import all rows. Values saved to <code>app/data/csv_upload_settings.json</code>.
        </Alert>

        {!isReady ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress size={28} />
          </Box>
        ) : displayTickers.length === 0 ? (
          <Alert type="warning">
            No assets configured. Add assets via the Assets &amp; Timeframes page first.
          </Alert>
        ) : (
          <Box sx={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr>
                  <th style={{
                    textAlign: 'left', padding: '6px 12px 10px 0',
                    fontWeight: 700, fontSize: 11, textTransform: 'uppercase',
                    letterSpacing: '.06em', color: '#64748b', whiteSpace: 'nowrap',
                  }}>
                    Ticker
                  </th>
                  {displayIntervals.map(iv => (
                    <th key={iv} style={{
                      padding: '6px 8px 10px', fontWeight: 600, fontSize: 11,
                      color: '#64748b', whiteSpace: 'nowrap', textAlign: 'center',
                    }}>
                      {iv}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {displayTickers.map((ticker, rowIdx) => (
                  <tr key={ticker} style={{ background: rowIdx % 2 === 0 ? '#fafafa' : '#fff' }}>
                    <td style={{ padding: '6px 12px 6px 0', whiteSpace: 'nowrap' }}>
                      <Chip label={ticker} color="primary" variant="outlined"
                        sx={{ fontWeight: 700, fontSize: 12, height: 26 }} />
                    </td>
                    {displayIntervals.map(iv => {
                      const val = (startDates[ticker] || {})[iv] || '';
                      return (
                        <td key={iv} style={{ padding: '4px 4px' }}>
                          <input
                            type="date"
                            value={val}
                            onChange={e => handleDateChange(ticker, iv, e.target.value)}
                            style={{
                              width: 128,
                              padding: '4px 6px',
                              border: `1px solid ${val ? '#86efac' : '#e2e8f0'}`,
                              borderRadius: 5,
                              fontSize: 11,
                              fontFamily: 'inherit',
                              outline: 'none',
                              background: val ? '#f0fdf4' : '#fafafa',
                              color: val ? '#166534' : '#94a3b8',
                              cursor: 'pointer',
                            }}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>
        )}

        <Box sx={{ mt: 3, display: 'flex', alignItems: 'center', gap: 2 }}>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={saving || !isReady}
            startIcon={saving ? <CircularProgress size={15} color="inherit" /> : null}
            sx={{ height: 36 }}
          >
            {saving ? 'Saving…' : 'Save Settings'}
          </Button>
          {saved && (
            <Typography color="success.main" fontWeight={700} sx={{ fontSize: 13 }}>
              ✓ Saved — takes effect on next CSV upload
            </Typography>
          )}
        </Box>
        {error && <Alert type="error" style={{ mt: 1.5 }}>{error}</Alert>}
      </Card>

      <Card title="How it works" accent="amber" style={{ mt: 2 }}>
        <Typography variant="body2" color="text.secondary" sx={{ fontSize: 13, lineHeight: 1.9 }}>
          The grid rows and columns come directly from your <strong>Assets</strong> and <strong>Timeframes</strong> pages —
          no hardcoded lists anywhere. When you upload a CSV, the backend detects the ticker and timeframe,
          looks up the start date for that exact combination from <code>csv_upload_settings.json</code>,
          and silently drops rows before that date. The upload result shows <strong>rows_skipped</strong> to confirm.
        </Typography>
      </Card>
    </Box>
  );
}
