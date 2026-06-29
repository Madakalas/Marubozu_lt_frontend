import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Chart, LineElement, PointElement, LineController, ScatterController,
  CategoryScale, LinearScale, Tooltip, Legend, Filler, Title,
} from 'chart.js';
import zoomPlugin from 'chartjs-plugin-zoom';
import {
  Box, Grid, Typography, Button, MenuItem, Select, CircularProgress,
  Divider, TextField,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import FilterListIcon from '@mui/icons-material/FilterList';
import { useAppCtx } from '../context/AppContext';
import { API, INTERVALS, fmt } from '../api';
import { PageHeader, Card, Alert, MetricGrid, Loading, SignalBadge, ConfBadge, DateRangePicker } from '../components/UI';

const axisHoverPlugin = {
  id: 'axisHoverLabels',
  afterEvent(chart, args) {
    const event = args.event;
    if (!event || event.type === 'mouseout') {
      chart.$axisHover = null;
      args.changed = true;
      return;
    }
    if (event.type !== 'mousemove' && event.type !== 'touchmove') return;
    chart.$axisHover = { x: event.x, y: event.y };
    args.changed = true;
  },
  afterDraw(chart) {
    const hover = chart.$axisHover;
    if (!hover) return;
    const { ctx, chartArea, scales } = chart;
    const xScale = scales.x;
    const yScale = scales.y;
    if (!xScale || !yScale) return;

    const x = Math.max(chartArea.left, Math.min(chartArea.right, hover.x));
    const y = Math.max(chartArea.top, Math.min(chartArea.bottom, hover.y));
    const xValue = xScale.getValueForPixel(x);
    const xIndex = Math.round(Number(xValue));
    const xLabel = chart.data.labels?.[xIndex];
    const yValue = yScale.getValueForPixel(y);
    if (!xLabel || !Number.isFinite(yValue)) return;

    const dateText = expandedDate(xLabel);
    const priceText = `$${Number(yValue).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.moveTo(chartArea.left, y);
    ctx.lineTo(chartArea.right, y);
    ctx.stroke();
    ctx.setLineDash([]);

    drawAxisPill(ctx, dateText, x, chartArea.bottom + 19, {
      anchor: 'center',
      minX: chartArea.left,
      maxX: chartArea.right,
    });
    drawAxisPill(ctx, priceText, chartArea.right + 8, y, {
      anchor: 'left',
      minX: chartArea.right + 4,
      maxX: chart.width - 6,
    });
    ctx.restore();
  },
};

const divergenceArrowPlugin = {
  id: 'divergenceArrows',
  afterEvent(chart, args, pluginOptions) {
    const event = args.event;
    if (!event || event.type === 'mouseout') {
      chart.$activeDivergence = null;
      args.changed = true;
      return;
    }
    if (event.type !== 'mousemove' && event.type !== 'touchmove') return;

    const points = pluginOptions?.points || [];
    const { scales } = chart;
    const xScale = scales.x;
    const yScale = scales.y;
    if (!points.length || !xScale || !yScale) return;

    let nearest = null;
    let nearestDistance = Infinity;
    points.forEach(point => {
      const x = xScale.getPixelForValue(point.toIndex);
      const y = yScale.getPixelForValue(point.toPrice);
      if (![x, y].every(Number.isFinite)) return;
      const distance = Math.hypot(event.x - x, event.y - y);
      if (distance < nearestDistance) {
        nearest = point;
        nearestDistance = distance;
      }
    });

    chart.$activeDivergence = nearest && nearestDistance <= 40 ? nearest : null;
    args.changed = true;
  },
  afterDraw(chart) {
    const point = chart.$activeDivergence;
    if (!point) return;

    const { ctx, chartArea, scales } = chart;
    const xScale = scales.x;
    const yScale = scales.y;
    if (!xScale || !yScale) return;

    ctx.save();
    {
      if (!Number.isFinite(point.fromIndex) || !Number.isFinite(point.toIndex)) return;
      const x1 = xScale.getPixelForValue(point.fromIndex);
      const y1 = yScale.getPixelForValue(point.fromPrice);
      const x2 = xScale.getPixelForValue(point.toIndex);
      const y2 = yScale.getPixelForValue(point.toPrice);
      if (![x1, y1, x2, y2].every(Number.isFinite)) return;
      if (x2 < chartArea.left || x1 > chartArea.right) return;

      const isBuy = point.signal === 'buy';
      const color = isBuy ? '#16a34a' : '#dc2626';
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const arrowTip = 10;
      const endX = x2 - ux * arrowTip;
      const endY = y2 - uy * arrowTip;

      // ── Clean dashed line — stands out from the solid price line ──
      ctx.setLineDash([8, 5]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);

      // ── Small origin dot (from-candle) ──
      ctx.beginPath();
      ctx.arc(x1, y1, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.stroke();

      // ── Arrowhead at destination ──
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = 12;
      ctx.beginPath();
      ctx.moveTo(endX, endY);
      ctx.lineTo(endX - head * Math.cos(angle - Math.PI / 7), endY - head * Math.sin(angle - Math.PI / 7));
      ctx.lineTo(endX - head * Math.cos(angle + Math.PI / 7), endY - head * Math.sin(angle + Math.PI / 7));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();

      // ── Compact tag — positioned OFFSET from the line midpoint so it doesn't overlap ──
      const tag = `${(point.type || 'div').toUpperCase()} · ${point.length || '?'}c`;
      ctx.font = '600 10px Inter, system-ui, sans-serif';
      const tw = Math.ceil(ctx.measureText(tag).width) + 10;
      const th = 18;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      // Offset the tag perpendicular to the line so it doesn't sit on top of signals
      const perpX = -uy;  // perpendicular direction
      const perpY = ux;
      const offsetDist = 22;
      // Choose side: push tag upward if line goes down, downward if line goes up
      const side = dy > 0 ? -1 : 1;
      const tagCX = midX + perpX * offsetDist * side;
      const tagCY = midY + perpY * offsetDist * side;
      const tagX = Math.max(chartArea.left + 2, Math.min(chartArea.right - tw - 2, tagCX - tw / 2));
      const tagY = Math.max(chartArea.top + 2, Math.min(chartArea.bottom - th - 2, tagCY - th / 2));

      roundRect(ctx, tagX, tagY, tw, th, 4);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.9;
      ctx.fill();
      ctx.globalAlpha = 1.0;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(tag, tagX + 5, tagY + 13);
    }
    ctx.restore();
  },
};

Chart.register(LineElement,PointElement,LineController,ScatterController,CategoryScale,LinearScale,Tooltip,Legend,Filler,Title,zoomPlugin,axisHoverPlugin,divergenceArrowPlugin);

const MONO = "'JetBrains Mono','Fira Code',monospace";
const selectSx = { fontSize: 13, height: 38 };
const CH = { blue:'#378ADD', green:'#1D9E75', red:'#E24B4A', purple:'#7F77DD', amber:'#EF9F27' };
const RETURN_HORIZONS = [6, 12, 18, 24, 48, 60, 72];


function calcF1F5Chart(row) {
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
  return f1+f2+f3+f4+f5;
}

// ── Day-bonus helpers (identical logic to BacktestResults) ───────────────────
const DOW_LABELS_CHART = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const jsDayToIdxChart  = { 1:0, 2:1, 3:2, 4:3, 5:4, 6:5, 0:6 };
function getDayIdxChart(ts) {
  if (!ts) return -1;
  return jsDayToIdxChart[new Date(ts).getUTCDay()];
}
function getReturnChart(row, hKey) {
  const hd = row.candle_data?.future_performance_data?.horizons?.[hKey];
  if (!hd?.available) return null;
  const n = parseFloat(hd.price_movement?.final_return_percent);
  return isNaN(n) ? null : n;
}
function calcStatsChart(rows, hKey) {
  const vals = rows.map(r => {
    const n = getReturnChart(r, hKey);
    if (n === null) return null;
    return { isProfit: r.signal === 'buy' ? n > 0 : n < 0 };
  }).filter(Boolean);
  if (!vals.length) return null;
  return { winRate: (vals.filter(v => v.isProfit).length / vals.length * 100).toFixed(1) };
}
function buildDayWrMap(signals) {
  const map = {};
  DOW_LABELS_CHART.forEach((label, idx) => {
    ['buy','sell'].forEach(sig => {
      const rows = signals.filter(r => getDayIdxChart(r.candle_close_ts) === idx && r.signal === sig);
      const st   = calcStatsChart(rows, '24_candles');
      map[`${label}|${sig}`] = st ? parseFloat(st.winRate) : 0;
    });
  });
  return map;
}
function calcDayBonusChart(row, dayWrMap) {
  const idx = getDayIdxChart(row.candle_close_ts);
  if (idx < 0) return 0;
  const wr = dayWrMap[`${DOW_LABELS_CHART[idx]}|${row.signal}`] ?? null;
  if (wr === null) return 0;
  if (wr >= 75) return 20; if (wr >= 60) return 10; if (wr >= 50) return 0;
  if (wr >= 40) return -10; return -20;
}

function getDynScore(row, dayWrMap = {}) {
  return (row.confidence||100) + calcF1F5Chart(row) + calcDayBonusChart(row, dayWrMap);
}


function confRadius(c){ return c>=130?12:c>=120?10:c>=110?9:8; }
function parseTsMs(ts){
  if (!ts) return NaN;
  const s = String(ts);
  // Remove PDT/PST/UTC timezone abbreviations that JS can't parse
  const cleaned = s.replace(/\s+(PDT|PST|UTC|GMT|EST|CST|MST)$/i, '');
  const normalized = /Z$|[+-]\d{2}:\d{2}$/.test(cleaned) ? cleaned : `${cleaned}Z`;
  const result = new Date(normalized).getTime();
  if (Number.isFinite(result)) return result;
  // Fallback: try direct parse
  return new Date(s).getTime();
}
function parsePrice(v){
  if (v == null) return NaN;
  if (typeof v === 'number') return v;
  return Number(String(v).replace(/[^0-9.-]/g, ''));
}
function shortDate(ts){
  const t = parseTsMs(ts);
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleDateString('en-US', { month:'short', day:'numeric' });
}
function expandedDate(ts){
  const t = parseTsMs(ts);
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleString('en-US', {
    month:'short', day:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit',
  });
}
function fmtNum(v, digits = 2) {
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(digits) : '—';
}
function compactStatus(v) {
  return v ? String(v).replace(/_/g, ' ') : '—';
}
function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
function drawAxisPill(ctx, text, x, y, { anchor, minX, maxX }) {
  ctx.font = '600 11px Inter, system-ui, sans-serif';
  const padX = 8;
  const h = 22;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  let left = anchor === 'center' ? x - w / 2 : x;
  left = Math.max(minX, Math.min(maxX - w, left));
  const top = y - h / 2;
  roundRect(ctx, left, top, w, h, 5);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, left + padX, top + 15);
}

function HorizonsTable({ data, type }) {
  if (!data) return (
    <Box sx={{ py: 3, textAlign: 'center', color: 'text.disabled', fontSize: 13 }}>
      No {type} signals
    </Box>
  );
  return (
    <Box sx={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead>
          <tr>
            {['Horizon', 'N', 'Avg return', 'Median', 'Win rate'].map(h => (
              <th key={h} style={{ textAlign: h === 'Horizon' ? 'left' : 'right', padding: '8px 12px', fontSize: 10, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: '#64748b', borderBottom: '2px solid #e0e5ef', whiteSpace: 'nowrap' }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map(r => (
            <tr key={r.h} style={{ borderBottom: '1px solid rgba(0,0,0,.04)' }}>
              <td style={{ padding: '7px 12px', fontFamily: MONO, fontSize: 12, fontWeight: 600, color: '#0f172a' }}>{r.h}c</td>
              <td style={{ padding: '7px 12px', textAlign: 'right', color: '#94a3b8', fontFamily: MONO }}>{r.n}</td>
              <td style={{ padding: '7px 12px', textAlign: 'right', fontFamily: MONO, color: parseFloat(r.avg) > 0 ? '#15803d' : parseFloat(r.avg) < 0 ? '#dc2626' : '#94a3b8' }}>
                {r.avg != null ? `${r.avg}%` : '—'}
              </td>
              <td style={{ padding: '7px 12px', textAlign: 'right', fontFamily: MONO, color: '#334155' }}>
                {r.med != null ? `${r.med}%` : '—'}
              </td>
              <td style={{ padding: '7px 12px', textAlign: 'right', fontFamily: MONO, fontWeight: 600, color: parseFloat(r.win) > 55 ? '#15803d' : parseFloat(r.win) < 45 ? '#dc2626' : '#b45309' }}>
                {r.win != null ? `${r.win}%` : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Box>
  );
}

export default function BacktestAnalysis({ isActive }) {
  const { ticker, setTicker, interval, setInterval, fromDate, setFromDate, toDate, setToDate, assetNames, tfValues } = useAppCtx();
  const [loading,  setLoading]  = useState(false);
  const [signals,  setSignals]  = useState([]);
  const [stats,    setStats]    = useState(null);
  const [error,    setError]    = useState('');
  const [selected, setSelected] = useState(null);
  const [selectedPoints, setSelectedPoints] = useState([]);
  const [pointSortBy, setPointSortBy] = useState('date_asc');
  const [chartReady, setChartReady] = useState(false);
  const [plotted, setPlotted] = useState({ buy:0, sell:0 });

  // Chart filter state
  const [chartSigTypes, setChartSigTypes] = useState(['buy', 'sell']);
  const [chartDateFrom,  setChartDateFrom]  = useState('');
  const [chartDateTo,    setChartDateTo]    = useState('');
  const [chartScoreMin,  setChartScoreMin]  = useState('');
  const [chartScoreMax,  setChartScoreMax]  = useState('');

  // Indicator filters
  const [chartRsiMin,    setChartRsiMin]    = useState('');
  const [chartRsiMax,    setChartRsiMax]    = useState('');
  const [chartAdxMin,    setChartAdxMin]    = useState('');
  const [chartAdxMax,    setChartAdxMax]    = useState('');
  const [chartBbpMin,    setChartBbpMin]    = useState('');
  const [chartBbpMax,    setChartBbpMax]    = useState('');
  const [chartSrsiMin,   setChartSrsiMin]   = useState('');
  const [chartSrsiMax,   setChartSrsiMax]   = useState('');

  // Ruleset filters
  const [excludedRulesets, setExcludedRulesets] = useState([]);
  const [includedRulesets, setIncludedRulesets] = useState([]);
  const [excludeOpen,      setExcludeOpen]      = useState(false);
  const [includeOpen,      setIncludeOpen]      = useState(false);
  const excludeRef = useRef(null);
  const includeRef = useRef(null);

  const chartRef  = useRef(null);
  const chartInst = useRef(null);
  const prevActive = useRef(false);
  const lastLoadedKey = useRef(null);

  useEffect(()=>()=>{chartInst.current?.destroy();},[]);

  const doLoad = useCallback(async () => {
    if (!ticker||!fromDate||!toDate){ setError('Asset, From date and To date are all required.'); return; }
    setLoading(true); setSignals([]); setStats(null); setError(''); setSelected(null); setSelectedPoints([]); setChartReady(false);
    chartInst.current?.destroy(); chartInst.current=null;

    try {
      const [priceRes, sigRes] = await Promise.all([
        fetch(API.getData, {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({ ticker, interval, from_datetime:fromDate+'T00:00', to_datetime:toDate+'T23:59' }),
        }).then(r=>r.json()),
        fetch(`${API.backtestResults}?ticker=${ticker}&chart_interval=${interval}&from_date=${fromDate}&to_date=${toDate}&limit=5000`)
          .then(r=>r.json()),
      ]);

      const rawRecords = (priceRes?.records||[]).filter(rec => rec.data?.candle_close_ts && !isNaN(parsePrice(rec.data?.close)));
      rawRecords.sort((a,b) => parseTsMs(a.data?.candle_close_ts) - parseTsMs(b.data?.candle_close_ts));
      const pricePoints = rawRecords.map(rec=>({ x:rec.data?.candle_close_ts, y:parsePrice(rec.data?.close), t:parseTsMs(rec.data?.candle_close_ts) }));
      fullRecordsRef.current = rawRecords;

      const sigs = (sigRes?.status==='success'&&sigRes?.data?.results) ? sigRes.data.results : [];
      if(sigRes?.data?.statistics) setStats(sigRes.data.statistics);

      if(pricePoints.length>0){
        pricePointsRef.current = pricePoints;
        setSignals(sigs);
        // chart rebuilt by filteredSignals effect
      } else {
        setError('No price data found for this date range. Ensure data exists for this ticker/interval.');
      }
    } catch(e){ setError(e.message); }
    finally { setLoading(false); }
  },[ticker,interval,fromDate,toDate]);// eslint-disable-line

  const loadWithCache = useCallback(async (force = false) => {
    const key = `${ticker}|${interval}|${fromDate}|${toDate}`;
    if (!force && lastLoadedKey.current === key) return;
    lastLoadedKey.current = key;
    await doLoad();
  }, [ticker, interval, fromDate, toDate, doLoad]);

  useEffect(() => {
    const nowActive = isActive !== false;
    if (!nowActive) return;
    if (!ticker || !interval || !fromDate || !toDate) return;
    void loadWithCache(false);
  }, [isActive, ticker, interval, fromDate, toDate, loadWithCache]);

  useEffect(() => {
    const nowActive = isActive !== false;
    if (nowActive && prevActive.current === false) {
      lastLoadedKey.current = null;
      if (ticker && interval && fromDate && toDate) void loadWithCache(true);
    }
    prevActive.current = nowActive;
  }, [isActive, ticker, interval, fromDate, toDate, loadWithCache]);

  const pricePointsRef  = useRef(null);
  const fullRecordsRef  = useRef([]);

  // Build day-WR map from ALL loaded signals (same formula as BacktestResults)
  const dayWrMap = useMemo(() => buildDayWrMap(signals), [signals]);

  // All unique rulesets from loaded signals
  const allRulesets = useMemo(() => {
    const set = new Set(signals.map(s => s.ruleset_number).filter(Boolean));
    return [...set].sort();
  }, [signals]);

  const excludedCount = useMemo(
    () => signals.filter(s => excludedRulesets.includes(s.ruleset_number)).length,
    [signals, excludedRulesets]
  );

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = e => {
      if (excludeRef.current && !excludeRef.current.contains(e.target)) setExcludeOpen(false);
      if (includeRef.current && !includeRef.current.contains(e.target)) setIncludeOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filteredSignals = useMemo(() => {
    const fromMs = chartDateFrom ? parseTsMs(chartDateFrom + 'T00:00') : null;
    const toMs   = chartDateTo   ? parseTsMs(chartDateTo   + 'T23:59') : null;
    return signals.filter(s => {
      if (excludedRulesets.length > 0 && excludedRulesets.includes(s.ruleset_number)) return false;
      if (includedRulesets.length > 0 && !includedRulesets.includes(s.ruleset_number)) return false;
      if (!chartSigTypes.includes(s.signal)) return false;
      if (fromMs != null && s.candle_close_ts && parseTsMs(s.candle_close_ts) < fromMs) return false;
      if (toMs   != null && s.candle_close_ts && parseTsMs(s.candle_close_ts) > toMs)   return false;
      const score = getDynScore(s, dayWrMap);
      if (chartScoreMin !== '' && score < Number(chartScoreMin)) return false;
      if (chartScoreMax !== '' && score > Number(chartScoreMax)) return false;
      const cd = s.candle_data || {};
      const rsi  = cd.rsi;
      const adx  = cd.adx_data?.adx;
      const bbp  = cd.bb_data?.bbp;
      const srsi = cd.srsi_k;
      if (chartRsiMin  !== '' && (rsi  == null || rsi  < Number(chartRsiMin)))  return false;
      if (chartRsiMax  !== '' && (rsi  == null || rsi  > Number(chartRsiMax)))  return false;
      if (chartAdxMin  !== '' && (adx  == null || adx  < Number(chartAdxMin)))  return false;
      if (chartAdxMax  !== '' && (adx  == null || adx  > Number(chartAdxMax)))  return false;
      if (chartBbpMin  !== '' && (bbp  == null || bbp  < Number(chartBbpMin)))  return false;
      if (chartBbpMax  !== '' && (bbp  == null || bbp  > Number(chartBbpMax)))  return false;
      if (chartSrsiMin !== '' && (srsi == null || srsi < Number(chartSrsiMin))) return false;
      if (chartSrsiMax !== '' && (srsi == null || srsi > Number(chartSrsiMax))) return false;
      return true;
    });
  }, [signals, dayWrMap, excludedRulesets, includedRulesets, chartSigTypes, chartDateFrom, chartDateTo,
      chartScoreMin, chartScoreMax, chartRsiMin, chartRsiMax, chartAdxMin, chartAdxMax,
      chartBbpMin, chartBbpMax, chartSrsiMin, chartSrsiMax]);

  const filteredPricePoints = useMemo(() => {
    if (!pricePointsRef.current) return null;
    const fromMs = chartDateFrom ? parseTsMs(chartDateFrom + 'T00:00') : null;
    const toMs   = chartDateTo   ? parseTsMs(chartDateTo   + 'T23:59') : null;
    if (!fromMs && !toMs) return pricePointsRef.current;
    return pricePointsRef.current.filter(p => {
      if (fromMs != null && p.t < fromMs) return false;
      if (toMs   != null && p.t > toMs)   return false;
      return true;
    });
  }, [signals, chartDateFrom, chartDateTo]); // eslint-disable-line

  useEffect(() => {
    if (!pricePointsRef.current) return;
    const pts = filteredPricePoints || pricePointsRef.current;
    if (!pts.length) return;
    const run = () => { if (chartRef.current) buildChart(pts, filteredSignals, ticker); };
    const id = setTimeout(run, 80);
    return () => clearTimeout(id);
  }, [filteredSignals, filteredPricePoints]); // eslint-disable-line

  function buildChart(pricePoints, sigs, tkr) {
    pricePointsRef.current = pricePoints;
    chartInst.current?.destroy();
    const labels = pricePoints.map(p=>p.x);
    const prices = pricePoints.map(p=>p.y);

    // Build label→fullRecord map for click lookup (correct even when chart is date-filtered)
    const labelToRecord = new Map();
    for (const rec of (fullRecordsRef.current || [])) {
      const ts = rec.data?.candle_close_ts;
      if (!ts) continue;
      labelToRecord.set(ts, rec);
      // Also register Z-variant so both match
      if (ts.endsWith('Z')) labelToRecord.set(ts.slice(0,-1), rec);
      else labelToRecord.set(ts + 'Z', rec);
    }
    const labelMap = new Map(labels.map((l,i)=>[l,i]));
    const priceByLabel = new Map(pricePoints.map(p=>[p.x,p.y]));

    // Build a sorted array of [timestamp_ms, label] for fast nearest lookup
    const sortedLabels = labels
      .map(l => ({ l, t: parseTsMs(l) }))
      .filter(x => Number.isFinite(x.t))
      .sort((a, b) => a.t - b.t);

    function nearestLabel(ts){
      if (!ts) return null;
      // 1. Exact match
      if (labelMap.has(ts)) return ts;
      // 2. Try with/without Z suffix & common timezone variants
      const variants = [
        String(ts).endsWith('Z') ? ts : ts + 'Z',
        String(ts).replace(/Z$/, ''),
        String(ts).replace(/\s+(PDT|PST|UTC|GMT|EST|CST|MST)$/i, ''),
        String(ts).replace(/\s+(PDT|PST|UTC|GMT|EST|CST|MST)$/i, '') + 'Z',
      ];
      for (const v of variants) { if (labelMap.has(v)) return v; }

      // 3. Binary-search for the closest price candle — NO distance cap
      //    Signals are always derived from the same price feed so there is
      //    always a valid nearby candle, even if the timestamp format differs.
      const t = parseTsMs(ts);
      if (!Number.isFinite(t)) return null;

      let lo = 0, hi = sortedLabels.length - 1, best = null, bestDiff = Infinity;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const d = Math.abs(sortedLabels[mid].t - t);
        if (d < bestDiff) { bestDiff = d; best = sortedLabels[mid].l; }
        if (sortedLabels[mid].t < t) lo = mid + 1; else hi = mid - 1;
      }
      // Also check neighbours of the winning mid in case rounding moved us off by one
      [best && sortedLabels[labelMap.get(best) - 1], best && sortedLabels[labelMap.get(best) + 1]]
        .forEach(nb => {
          if (!nb) return;
          const d = Math.abs(nb.t - t);
          if (d < bestDiff) { bestDiff = d; best = nb.l; }
        });
      return best;   // always returns something if sortedLabels is non-empty
    }

    const buySigs  = sigs.filter(s => s.signal === 'buy');
    const sellSigs = sigs.filter(s => s.signal === 'sell');

    const buyPts  = buySigs
      .map(s => {
        const x = nearestLabel(s.candle_close_ts);
        const y = parsePrice(s.close ?? s.candle_data?.close);
        return { x, y, sig: s };
      })
      .filter(p => p.x != null && Number.isFinite(p.y));

    const sellPts = sellSigs
      .map(s => {
        const x = nearestLabel(s.candle_close_ts);
        const y = parsePrice(s.close ?? s.candle_data?.close);
        return { x, y, sig: s };
      })
      .filter(p => p.x != null && Number.isFinite(p.y));
    setPlotted({ buy: buyPts.length, sell: sellPts.length });
    const signalPts = [...buyPts, ...sellPts];
    const divergenceArrows = signalPts.map(pt => {
      const div = pt.sig.candle_data?.divergence_data || {};
      const fromCandleData = div.from_candle_data || {};

      // Try multiple timestamp sources for the from-candle
      const fromTs = div.from_candle_ts_pdt
                  || div.from_candle_ts_utc
                  || fromCandleData.ts_pdt
                  || fromCandleData.ts_utc
                  || fromCandleData.candle_close_ts
                  || null;

      const fromLabel = fromTs ? nearestLabel(fromTs) : null;

      // If from-candle is before the chart range, use the first label as visual anchor
      const effectiveFromLabel = fromLabel || (fromTs ? labels[0] : null);
      if (!effectiveFromLabel) return null;

      const fromPrice = parsePrice(fromCandleData.close ?? priceByLabel.get(effectiveFromLabel));
      const toPrice = parsePrice(div.to_candle_data?.close ?? pt.y);
      const datasetIndex = pt.sig.signal === 'buy' ? 1 : 2;
      const dataIndex = pt.sig.signal === 'buy' ? buyPts.indexOf(pt) : sellPts.indexOf(pt);

      const fromIdx = labelMap.get(effectiveFromLabel);
      const toIdx = labelMap.get(pt.x);

      if (!Number.isFinite(fromIdx) || !Number.isFinite(toIdx)) return null;

      return {
        datasetIndex,
        dataIndex,
        fromIndex: fromIdx,
        toIndex: toIdx,
        fromPrice: Number.isFinite(fromPrice) ? fromPrice : (priceByLabel.get(effectiveFromLabel) || pt.y),
        toPrice,
        signal: pt.sig.signal,
        type: div.type,
        length: div.length,
      };
    }).filter(p => p && Number.isFinite(p.fromPrice) && Number.isFinite(p.toPrice));
    console.log(`[chart] divergenceArrows built: ${divergenceArrows.length} of ${signalPts.length} signals`);

    chartInst.current = new Chart(chartRef.current, {
      type:'line',
      data:{
        labels,
        datasets:[
          { label:`${tkr} Price`, data:prices, borderColor:CH.blue, backgroundColor:'rgba(55,138,221,0.05)', borderWidth:1.5, pointRadius:0, pointHoverRadius:0, fill:true, tension:0, order:3, normalized:true, spanGaps:false },
          { label:'Buy signals',  data:buyPts.map(p=>({x:p.x,y:p.y})), type:'scatter', showLine:false, pointStyle:'triangle', pointRadius:buyPts.map(p=>confRadius(p.sig.confidence)), pointBackgroundColor:CH.green, pointBorderColor:'#fff', pointBorderWidth:2, pointHoverRadius:14, pointHoverBorderWidth:3, order:1 },
          { label:'Sell signals', data:sellPts.map(p=>({x:p.x,y:p.y})), type:'scatter', showLine:false, pointStyle:'triangle', rotation:180, pointRadius:sellPts.map(p=>confRadius(p.sig.confidence)), pointBackgroundColor:CH.red, pointBorderColor:'#fff', pointBorderWidth:2, pointHoverRadius:14, pointHoverBorderWidth:3, order:2 },
        ],
      },
      options:{
        responsive:true, maintainAspectRatio:false,
        animation:false,
        interaction:{mode:'nearest',intersect:true},
        plugins:{
          legend:{ position:'top', labels:{ font:{size:12}, color:'#374151', usePointStyle:true, padding:16 } },
          title:{ display:true, text:`${tkr} Price Chart with Trading Signals`, font:{ size:16, weight:'700' }, color:'#0f172a', padding:{ bottom:12 } },
          zoom:{
            limits:{ x:{ min:'original', max:'original', minRange: Math.max(10, Math.floor(labels.length * 0.02)) }, y:{ min:'original', max:'original' } },
            pan:{
              enabled:true,
              mode:'x',
              threshold:8,
              onPanComplete({ chart }) { chart.update('none'); },
            },
            zoom:{
              wheel:{ enabled:true, speed:0.03 },
              pinch:{ enabled:true },
              drag:{ enabled:false },
              mode:'x',
              onZoomComplete({ chart }) { chart.update('none'); },
            },
          },
          divergenceArrows:{ points:divergenceArrows },
          tooltip:{
            backgroundColor:'rgba(15,23,42,.95)', titleColor:'#e2e8f0', bodyColor:'#cbd5e1', borderColor:'rgba(255,255,255,.15)', borderWidth:1, padding:14,
            cornerRadius: 8,
            bodySpacing: 5,
            titleFont: { size: 13, weight: '700' },
            bodyFont: { size: 11.5 },
            displayColors:true,
            usePointStyle: true,
            boxWidth: 10,
            boxHeight: 10,
            boxPadding: 4,
            caretSize: 8,
            caretPadding: 12,
            callbacks:{
              title:items=>{
                if(!items?.length) return '';
                const first = items[0];
                if (first.datasetIndex === 0) return expandedDate(labels[first.dataIndex]);
                const pts = first.datasetIndex===1?buyPts:sellPts;
                return expandedDate(pts[first.dataIndex]?.x);
              },
              label:ctx=>{
                if(ctx.datasetIndex===0) return ` Price: $${fmt.price(ctx.raw)}`;
                const pts=ctx.datasetIndex===1?buyPts:sellPts;
                const pt=pts[ctx.dataIndex]; if(!pt) return '';
                const s=pt.sig;
                const cd = s.candle_data || {};
                const div = cd.divergence_data || {};
                const bb = cd.bb_data || {};
                const adx = cd.adx_data || {};
                const perf6 = cd.future_performance_data?.horizons?.['6_candles']?.price_movement?.final_return_percent;
                const perf12 = cd.future_performance_data?.horizons?.['12_candles']?.price_movement?.final_return_percent;
                const perf24 = cd.future_performance_data?.horizons?.['24_candles']?.price_movement?.final_return_percent;
                return [
                  `⬤ ${s.signal?.toUpperCase()} Signal - $${fmt.price(pt.y)} (${s.confidence}%)`,
                  `   ${div.length ? div.length : '—'} candles, ${div.price_change_percent != null ? `${fmtNum(div.price_change_percent)}% change` : '—'}`,
                  `   From: ${div.from_candle_ts_pdt || div.from_candle_ts_utc ? expandedDate(div.from_candle_ts_pdt || div.from_candle_ts_utc) : '—'}`,
                  `          $${fmt.price(div.from_candle_data?.close)}, RSI ${fmtNum(div.from_candle_data?.rsi)}, ${compactStatus(div.from_candle_data?.bb_data?.candle_status)}`,
                  `   To   : ${expandedDate(pt.x)}`,
                  `          $${fmt.price(pt.y)}, RSI ${fmtNum(cd.rsi)}, ${compactStatus(bb.candle_status)}`,
                  `   Rule: ${s.ruleset_name || s.ruleset_number} : ${div.type || '—'} Div + (Div Length ${div.length || '—'})`,
                  `   ADX: ${fmtNum(adx.adx, 1)} · DI+ ${fmtNum(adx.dip, 1)} · DI- ${fmtNum(adx.din, 1)}`,
                  `   Forward: 6c ${perf6 != null ? `${fmtNum(perf6)}%` : '—'} · 12c ${perf12 != null ? `${fmtNum(perf12)}%` : '—'} · 24c ${perf24 != null ? `${fmtNum(perf24)}%` : '—'}`,
                ];
              },
            },
          },
        },
        scales:{
          x:{ grid:{color:'rgba(0,0,0,.04)'}, ticks:{ color:'#9ca3af', font:{size:11}, maxTicksLimit:14, callback:function(val){ return shortDate(this.getLabelForValue(val)); } } },
          y:{ position:'right', title:{ display:true, text:'Price (USD)', font:{ size:12, weight:'600' }, color:'#64748b' }, grid:{color:'rgba(0,0,0,.04)'}, afterFit(scale){ scale.width += 56; }, ticks:{ color:'#9ca3af', font:{size:11}, maxTicksLimit:10, callback:v=>`$${Number(v).toLocaleString()}` } },
        },
        onClick:(evt,elements)=>{
          // ── Signal marker clicked ──────────────────────────────────
          const sigEl = elements.find(e=>e.datasetIndex===1||e.datasetIndex===2);
          if (sigEl) {
            const pts = sigEl.datasetIndex===1 ? buyPts : sellPts;
            const pt  = pts[sigEl.dataIndex];   // FIX: was sigEl.index
            if (!pt) return;
            const sig = pt.sig;
            const entry = {
              _id:    `sig-${sig.id}`,
              id:     sig.id,
              isSignal: true,
              signal: sig.signal,
              confidence: sig.confidence,
              ruleset_number: sig.ruleset_number,
              ruleset_name:   sig.ruleset_name,
              candle_close_ts: sig.candle_close_ts,
              data: sig.candle_data || {},
            };
            setSelected(sig);
            setSelectedPoints(prev => {
              if (prev.some(p=>p._id===entry._id)) return prev.filter(p=>p._id!==entry._id);
              return [...prev, entry];
            });
            return;
          }
          // ── Price line click — label-based lookup (correct even when date-filtered) ──
          const chart = chartInst.current;
          if (!chart) return;
          const xScale = chart.scales?.x;
          if (!xScale) return;
          // offsetX is canvas-relative; fall back to evt.x for Chart.js synthetic events
          const canvasX = evt.offsetX ?? evt.x ?? 0;
          const xValue  = xScale.getValueForPixel(canvasX);
          const idx     = Math.max(0, Math.min(labels.length - 1, Math.round(Number(xValue))));
          const label   = labels[idx];   // exact timestamp string used as chart label
          const rec     = labelToRecord.get(label);  // always finds correct record regardless of filter
          if (!rec) return;
          const entry = {
            _id: `rec-${rec.id ?? idx}`,
            id:  rec.id ?? idx,
            isSignal: false,
            candle_close_ts: rec.data?.candle_close_ts,
            data: rec.data || {},
          };
          setSelectedPoints(prev => {
            if (prev.some(p=>p._id===entry._id)) return prev.filter(p=>p._id!==entry._id);
            return [...prev, entry];
          });
        },
        onHover:(evt,elements,chart)=>{
          const onSignal = elements.some(e=>e.datasetIndex===1||e.datasetIndex===2);
          chart.canvas.style.cursor = onSignal ? 'pointer' : 'crosshair';
        },
      },
    });
    setChartReady(true);
  }

  function calcHorizons(sigs,type){
    const f=sigs.filter(s=>s.signal===type);
    if(!f.length) return null;
    return RETURN_HORIZONS.map(h=>{
      const vals=f.map(s=>s.candle_data?.future_performance_data?.horizons?.[`${h}_candles`]?.price_movement?.final_return_percent).filter(v=>v!=null);
      if(!vals.length) return{h,avg:null,med:null,win:null,n:0};
      const avg=vals.reduce((a,b)=>a+b,0)/vals.length;
      const sorted=[...vals].sort((a,b)=>a-b);
      const med=sorted.length%2?sorted[Math.floor(sorted.length/2)]:(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2;
      const win=vals.filter(v=>v>0).length/vals.length*100;
      return{h,avg:avg.toFixed(2),med:med.toFixed(2),win:win.toFixed(1),n:vals.length};
    });
  }

  const buyH=signals.length?calcHorizons(signals,'buy'):null;
  const sellH=signals.length?calcHorizons(signals,'sell'):null;

  return (
    <Box sx={{ p: 3 }}>
      <PageHeader title="Chart Analysis" sub="Price chart with signal overlays · forward returns · signal detail inspector" />

      <Card title="Parameters">
        {/* Row 1: Asset / Interval / Date */}
        <Grid container spacing={2} alignItems="flex-end" sx={{ mb: 2.5 }}>
          <Grid item xs={6} sm={3}>
            <Typography sx={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.1em', color: '#475569', mb: 1 }}>Asset</Typography>
            <Select fullWidth value={ticker} onChange={e=>setTicker(e.target.value)}
              sx={{ height: 48, fontSize: 15, fontWeight: 700, borderRadius: '10px', '& .MuiOutlinedInput-notchedOutline': { borderWidth: 2 } }}>
              {(assetNames.length?assetNames:[ticker]).map(n=>(
                <MenuItem key={n} value={n} sx={{ fontSize: 14, fontWeight: 600 }}>{n}</MenuItem>
              ))}
            </Select>
          </Grid>
          <Grid item xs={6} sm={3}>
            <Typography sx={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.1em', color: '#475569', mb: 1 }}>Interval</Typography>
            <Select fullWidth value={interval} onChange={e=>setInterval(e.target.value)}
              sx={{ height: 48, fontSize: 15, fontWeight: 700, borderRadius: '10px', '& .MuiOutlinedInput-notchedOutline': { borderWidth: 2 } }}>
              {(tfValues.length?tfValues:INTERVALS).map(v=>(
                <MenuItem key={v} value={v} sx={{ fontSize: 14, fontWeight: 600 }}>{v}</MenuItem>
              ))}
            </Select>
          </Grid>
          <Grid item xs={12} sm={6}>
            <DateRangePicker
              from={fromDate} to={toDate}
              onFromChange={v => { setFromDate(v); if (!toDate || (v && toDate < v)) setToDate(v); }}
              onToChange={setToDate}
            />
          </Grid>
        </Grid>

        {/* Row 2: Chart filters */}
        <Box sx={{ p: 2, borderRadius: '12px', bgcolor: '#f8fafc', border: '1.5px solid #e2e8f0', mb: 2 }}>
          <Typography sx={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.1em', color: '#94a3b8', mb: 1.5 }}>
            <FilterListIcon sx={{ fontSize: 12, mr: 0.5, verticalAlign: 'middle' }} />Chart Signal Filters
          </Typography>
          <Grid container spacing={2} alignItems="flex-end">

            {/* Signal Type */}
            <Grid item xs={12} sm={3}>
              <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: '#475569', mb: 0.75 }}>Signal Type</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                {[{ v:'buy', l:'Buy', color:'#15803d' }, { v:'sell', l:'Sell', color:'#dc2626' }].map(s => {
                  const active = chartSigTypes.includes(s.v);
                  return (
                    <Box key={s.v} onClick={() => setChartSigTypes(prev =>
                      prev.includes(s.v) ? prev.filter(x => x !== s.v) : [...prev, s.v]
                    )} sx={{
                      flex: 1, py: 1, borderRadius: '10px', cursor: 'pointer', fontSize: 13, fontWeight: 800,
                      textAlign: 'center', transition: 'all .15s',
                      bgcolor: active ? s.color : '#fff',
                      color: active ? '#fff' : '#64748b',
                      border: `2px solid ${active ? s.color : '#e2e8f0'}`,
                      '&:hover': { borderColor: s.color },
                    }}>{s.l}</Box>
                  );
                })}
              </Box>
            </Grid>

            {/* Date range for signals */}
            <Grid item xs={12} sm={4}>
              <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: '#475569', mb: 0.75 }}>Signal Date Range</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <TextField size="small" type="date" label="From" value={chartDateFrom} onChange={e=>setChartDateFrom(e.target.value)}
                  InputLabelProps={{ shrink: true }} sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 44, borderRadius: '10px', fontSize: 13 } }} />
                <TextField size="small" type="date" label="To" value={chartDateTo} onChange={e=>setChartDateTo(e.target.value)}
                  InputLabelProps={{ shrink: true }} sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 44, borderRadius: '10px', fontSize: 13 } }} />
              </Box>
            </Grid>

            {/* Score min/max */}
            <Grid item xs={12} sm={4}>
              <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: '#475569', mb: 0.75 }}>Dynamic Score Range</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <TextField size="small" type="number" label="Min Score" value={chartScoreMin} onChange={e=>setChartScoreMin(e.target.value)}
                  placeholder="e.g. 150" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 44, borderRadius: '10px', fontSize: 13 } }} />
                <TextField size="small" type="number" label="Max Score" value={chartScoreMax} onChange={e=>setChartScoreMax(e.target.value)}
                  placeholder="e.g. 300" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 44, borderRadius: '10px', fontSize: 13 } }} />
              </Box>
            </Grid>

          </Grid>

          {/* Row 2: Indicator filters */}
          <Grid container spacing={2} alignItems="flex-end" sx={{ mt: 0.5 }}>

            {/* RSI */}
            <Grid item xs={6} sm={3}>
              <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: '#475569', mb: 0.75 }}>RSI</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <TextField size="small" type="number" label="From" value={chartRsiMin} onChange={e=>setChartRsiMin(e.target.value)}
                  placeholder="0" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 38, borderRadius: '10px', fontSize: 12 } }} />
                <TextField size="small" type="number" label="To" value={chartRsiMax} onChange={e=>setChartRsiMax(e.target.value)}
                  placeholder="100" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 38, borderRadius: '10px', fontSize: 12 } }} />
              </Box>
            </Grid>

            {/* ADX */}
            <Grid item xs={6} sm={3}>
              <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: '#475569', mb: 0.75 }}>ADX</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <TextField size="small" type="number" label="From" value={chartAdxMin} onChange={e=>setChartAdxMin(e.target.value)}
                  placeholder="0" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 38, borderRadius: '10px', fontSize: 12 } }} />
                <TextField size="small" type="number" label="To" value={chartAdxMax} onChange={e=>setChartAdxMax(e.target.value)}
                  placeholder="100" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 38, borderRadius: '10px', fontSize: 12 } }} />
              </Box>
            </Grid>

            {/* BBP */}
            <Grid item xs={6} sm={3}>
              <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: '#475569', mb: 0.75 }}>BBP (%B)</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <TextField size="small" type="number" label="From" value={chartBbpMin} onChange={e=>setChartBbpMin(e.target.value)}
                  placeholder="-0.5" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 38, borderRadius: '10px', fontSize: 12 } }} />
                <TextField size="small" type="number" label="To" value={chartBbpMax} onChange={e=>setChartBbpMax(e.target.value)}
                  placeholder="1.5" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 38, borderRadius: '10px', fontSize: 12 } }} />
              </Box>
            </Grid>

            {/* SRSI-K */}
            <Grid item xs={6} sm={3}>
              <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: '#475569', mb: 0.75 }}>StochRSI-K</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <TextField size="small" type="number" label="From" value={chartSrsiMin} onChange={e=>setChartSrsiMin(e.target.value)}
                  placeholder="0" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 38, borderRadius: '10px', fontSize: 12 } }} />
                <TextField size="small" type="number" label="To" value={chartSrsiMax} onChange={e=>setChartSrsiMax(e.target.value)}
                  placeholder="100" sx={{ flex: 1, '& .MuiOutlinedInput-root': { height: 38, borderRadius: '10px', fontSize: 12 } }} />
              </Box>
            </Grid>

          </Grid>

          {/* Row 3: Ruleset dropdowns */}
          {signals.length > 0 && (
            <Box sx={{ mt: 1.5, pt: 1.5, borderTop: '1px dashed #e2e8f0', display: 'flex', gap: 2, flexWrap: 'wrap' }}>

              {/* EXCLUDE dropdown */}
              <Box ref={excludeRef} sx={{ position: 'relative', flex: '1', minWidth: 240 }}>
                <Typography sx={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.1em', color: '#475569', mb: 0.75 }}>
                  Exclude rulesets
                </Typography>
                <Box onClick={() => { setExcludeOpen(v => !v); setIncludeOpen(false); }} sx={{
                  height: 48, borderRadius: '10px', border: `2px solid ${excludedRulesets.length > 0 ? '#dc2626' : '#e2e8f0'}`,
                  bgcolor: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  px: 1.5, cursor: 'pointer', userSelect: 'none', transition: 'all .15s',
                  '&:hover': { borderColor: excludedRulesets.length > 0 ? '#b91c1c' : '#94a3b8' },
                }}>
                  <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center', flex: 1, overflow: 'hidden' }}>
                    {excludedRulesets.length === 0
                      ? <Typography sx={{ fontSize: 13, color: '#94a3b8', fontWeight: 500 }}>None excluded — all shown</Typography>
                      : excludedRulesets.map(rs => (
                          <Box key={rs} sx={{ display: 'flex', alignItems: 'center', gap: 0.25, px: 0.75, py: 0.25,
                            borderRadius: '6px', bgcolor: '#fee2e2', border: '1px solid #fca5a5' }}>
                            <Typography sx={{ fontSize: 10, fontWeight: 700, color: '#dc2626', whiteSpace: 'nowrap' }}>{rs}</Typography>
                            <Box onClick={e => { e.stopPropagation(); setExcludedRulesets(p => p.filter(x => x !== rs)); }}
                              sx={{ ml: 0.25, cursor: 'pointer', color: '#dc2626', fontSize: 10, lineHeight: 1, '&:hover': { color: '#991b1b' } }}>✕</Box>
                          </Box>
                        ))
                    }
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                    {excludedRulesets.length > 0 && (
                      <Box onClick={e => { e.stopPropagation(); setExcludedRulesets([]); }}
                        sx={{ px: 0.75, py: 0.25, borderRadius: '6px', bgcolor: '#fef2f2', color: '#dc2626', fontSize: 10, fontWeight: 700, cursor: 'pointer', '&:hover': { bgcolor: '#fee2e2' } }}>
                        Clear
                      </Box>
                    )}
                    <Typography sx={{ fontSize: 12, color: '#94a3b8', ml: 0.5 }}>{excludeOpen ? '▲' : '▼'}</Typography>
                  </Box>
                </Box>
                {excludeOpen && (
                  <Box sx={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 999,
                    bgcolor: '#fff', border: '2px solid #e2e8f0', borderRadius: '12px', boxShadow: '0 8px 24px rgba(0,0,0,.12)',
                    maxHeight: 320, overflowY: 'auto' }}>
                    <Box sx={{ p: 1, borderBottom: '1px solid #f1f5f9', display: 'flex', gap: 0.75 }}>
                      <Box onClick={() => setExcludedRulesets([...allRulesets])} sx={{
                        px: 1.5, py: 0.5, borderRadius: '6px', bgcolor: '#fee2e2', color: '#dc2626', fontSize: 10, fontWeight: 800, cursor: 'pointer', '&:hover': { bgcolor: '#fecaca' }
                      }}>Exclude all</Box>
                      <Box onClick={() => setExcludedRulesets([])} sx={{
                        px: 1.5, py: 0.5, borderRadius: '6px', bgcolor: '#f1f5f9', color: '#475569', fontSize: 10, fontWeight: 800, cursor: 'pointer', '&:hover': { bgcolor: '#e2e8f0' }
                      }}>Clear</Box>
                    </Box>
                    {allRulesets.map(rs => {
                      const checked = excludedRulesets.includes(rs);
                      const isBuy   = !rs.toLowerCase().includes('sell');
                      return (
                        <Box key={rs} onClick={() => setExcludedRulesets(p => checked ? p.filter(x => x !== rs) : [...p, rs])}
                          sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1, cursor: 'pointer',
                            bgcolor: checked ? '#fff5f5' : 'transparent',
                            '&:hover': { bgcolor: checked ? '#fee2e2' : '#f8fafc' },
                            borderBottom: '0.5px solid #f1f5f9' }}>
                          <Box sx={{ width: 16, height: 16, borderRadius: '4px', flexShrink: 0,
                            bgcolor: checked ? '#dc2626' : '#fff',
                            border: `2px solid ${checked ? '#dc2626' : '#cbd5e1'}`,
                            display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {checked && <Typography sx={{ fontSize: 10, color: '#fff', fontWeight: 900, lineHeight: 1 }}>✓</Typography>}
                          </Box>
                          <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <Typography sx={{ fontSize: 12, fontWeight: 600, color: checked ? '#dc2626' : '#1e293b' }}>{rs}</Typography>
                            <Box sx={{ px: 0.75, py: 0.2, borderRadius: '4px',
                              bgcolor: isBuy ? '#dcfce7' : '#fee2e2', color: isBuy ? '#15803d' : '#dc2626',
                              fontSize: 9, fontWeight: 800 }}>
                              {isBuy ? 'BUY' : 'SELL'}
                            </Box>
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                )}
                {excludedRulesets.length > 0 && (
                  <Typography sx={{ fontSize: 10, color: '#dc2626', mt: 0.5, fontWeight: 600 }}>
                    −{excludedCount} signals removed
                  </Typography>
                )}
              </Box>

              {/* INCLUDE (show only) dropdown */}
              <Box ref={includeRef} sx={{ position: 'relative', flex: '1', minWidth: 240 }}>
                <Typography sx={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.1em', color: '#475569', mb: 0.75 }}>
                  Show only rulesets
                </Typography>
                <Box onClick={() => { setIncludeOpen(v => !v); setExcludeOpen(false); }} sx={{
                  height: 48, borderRadius: '10px', border: `2px solid ${includedRulesets.length > 0 ? '#1d4ed8' : '#e2e8f0'}`,
                  bgcolor: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  px: 1.5, cursor: 'pointer', userSelect: 'none', transition: 'all .15s',
                  '&:hover': { borderColor: includedRulesets.length > 0 ? '#1e40af' : '#94a3b8' },
                }}>
                  <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center', flex: 1, overflow: 'hidden' }}>
                    {includedRulesets.length === 0
                      ? <Typography sx={{ fontSize: 13, color: '#94a3b8', fontWeight: 500 }}>All rulesets — no filter</Typography>
                      : includedRulesets.map(rs => (
                          <Box key={rs} sx={{ display: 'flex', alignItems: 'center', gap: 0.25, px: 0.75, py: 0.25,
                            borderRadius: '6px', bgcolor: '#dbeafe', border: '1px solid #93c5fd' }}>
                            <Typography sx={{ fontSize: 10, fontWeight: 700, color: '#1d4ed8', whiteSpace: 'nowrap' }}>{rs}</Typography>
                            <Box onClick={e => { e.stopPropagation(); setIncludedRulesets(p => p.filter(x => x !== rs)); }}
                              sx={{ ml: 0.25, cursor: 'pointer', color: '#1d4ed8', fontSize: 10, lineHeight: 1, '&:hover': { color: '#1e3a8a' } }}>✕</Box>
                          </Box>
                        ))
                    }
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                    {includedRulesets.length > 0 && (
                      <Box onClick={e => { e.stopPropagation(); setIncludedRulesets([]); }}
                        sx={{ px: 0.75, py: 0.25, borderRadius: '6px', bgcolor: '#eff6ff', color: '#1d4ed8', fontSize: 10, fontWeight: 700, cursor: 'pointer', '&:hover': { bgcolor: '#dbeafe' } }}>
                        Clear
                      </Box>
                    )}
                    <Typography sx={{ fontSize: 12, color: '#94a3b8', ml: 0.5 }}>{includeOpen ? '▲' : '▼'}</Typography>
                  </Box>
                </Box>
                {includeOpen && (
                  <Box sx={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 999,
                    bgcolor: '#fff', border: '2px solid #e2e8f0', borderRadius: '12px', boxShadow: '0 8px 24px rgba(0,0,0,.12)',
                    maxHeight: 320, overflowY: 'auto' }}>
                    <Box sx={{ p: 1, borderBottom: '1px solid #f1f5f9', display: 'flex', gap: 0.75 }}>
                      <Box onClick={() => setIncludedRulesets([...allRulesets])} sx={{
                        px: 1.5, py: 0.5, borderRadius: '6px', bgcolor: '#dbeafe', color: '#1d4ed8', fontSize: 10, fontWeight: 800, cursor: 'pointer', '&:hover': { bgcolor: '#bfdbfe' }
                      }}>Select all</Box>
                      <Box onClick={() => setIncludedRulesets([])} sx={{
                        px: 1.5, py: 0.5, borderRadius: '6px', bgcolor: '#f1f5f9', color: '#475569', fontSize: 10, fontWeight: 800, cursor: 'pointer', '&:hover': { bgcolor: '#e2e8f0' }
                      }}>Clear</Box>
                    </Box>
                    {allRulesets.map(rs => {
                      const checked = includedRulesets.includes(rs);
                      const isBuy   = !rs.toLowerCase().includes('sell');
                      return (
                        <Box key={rs} onClick={() => setIncludedRulesets(p => checked ? p.filter(x => x !== rs) : [...p, rs])}
                          sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1, cursor: 'pointer',
                            bgcolor: checked ? '#eff6ff' : 'transparent',
                            '&:hover': { bgcolor: checked ? '#dbeafe' : '#f8fafc' },
                            borderBottom: '0.5px solid #f1f5f9' }}>
                          <Box sx={{ width: 16, height: 16, borderRadius: '4px', flexShrink: 0,
                            bgcolor: checked ? '#1d4ed8' : '#fff',
                            border: `2px solid ${checked ? '#1d4ed8' : '#cbd5e1'}`,
                            display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {checked && <Typography sx={{ fontSize: 10, color: '#fff', fontWeight: 900, lineHeight: 1 }}>✓</Typography>}
                          </Box>
                          <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <Typography sx={{ fontSize: 12, fontWeight: 600, color: checked ? '#1d4ed8' : '#1e293b' }}>{rs}</Typography>
                            <Box sx={{ px: 0.75, py: 0.2, borderRadius: '4px',
                              bgcolor: isBuy ? '#dcfce7' : '#fee2e2', color: isBuy ? '#15803d' : '#dc2626',
                              fontSize: 9, fontWeight: 800 }}>
                              {isBuy ? 'BUY' : 'SELL'}
                            </Box>
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                )}
                {includedRulesets.length > 0 && (
                  <Typography sx={{ fontSize: 10, color: '#1d4ed8', mt: 0.5, fontWeight: 600 }}>
                    Showing {includedRulesets.length} of {allRulesets.length} rulesets
                  </Typography>
                )}
              </Box>

            </Box>
          )}

          {/* Active filter summary + clear */}
          {(chartSigTypes.length < 2 || chartDateFrom || chartDateTo || chartScoreMin !== '' || chartScoreMax !== '' ||
            chartRsiMin !== '' || chartRsiMax !== '' || chartAdxMin !== '' || chartAdxMax !== '' ||
            chartBbpMin !== '' || chartBbpMax !== '' || chartSrsiMin !== '' || chartSrsiMax !== '' ||
            excludedRulesets.length > 0 || includedRulesets.length > 0) && (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 1.5 }}>
              <Typography sx={{ fontSize: 11, color: '#64748b' }}>
                Showing <strong style={{ color: '#1d4ed8' }}>{filteredSignals.length}</strong> of <strong>{signals.length}</strong> signals on chart
              </Typography>
              <Box onClick={() => {
                setChartSigTypes(['buy','sell']);
                setChartDateFrom(''); setChartDateTo('');
                setChartScoreMin(''); setChartScoreMax('');
                setChartRsiMin('');  setChartRsiMax('');
                setChartAdxMin('');  setChartAdxMax('');
                setChartBbpMin('');  setChartBbpMax('');
                setChartSrsiMin(''); setChartSrsiMax('');
                setExcludedRulesets([]); setIncludedRulesets([]);
              }} sx={{ px: 1.5, py: 0.4, borderRadius: '8px', cursor: 'pointer', fontSize: 11, fontWeight: 700,
                bgcolor: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5', '&:hover': { bgcolor: '#fecaca' } }}>
                ✕ Clear filters
              </Box>
            </Box>
          )}
        </Box>

        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
          <Button
            variant="contained"
            onClick={() => void loadWithCache(true)}
            disabled={loading || !ticker}
            startIcon={loading ? <CircularProgress size={16} color="inherit" /> : <SearchIcon />}
            sx={{ height: 44, borderRadius: '10px', fontSize: 13, fontWeight: 700 }}
          >
            {loading ? 'Loading…' : 'Generate Chart'}
          </Button>
          <Button variant="outlined" startIcon={<RestartAltIcon />}
            onClick={() => {
              setChartSigTypes(['buy','sell']);
              setChartDateFrom(''); setChartDateTo('');
              setChartScoreMin(''); setChartScoreMax('');
              setChartRsiMin('');  setChartRsiMax('');
              setChartAdxMin('');  setChartAdxMax('');
              setChartBbpMin('');  setChartBbpMax('');
              setChartSrsiMin(''); setChartSrsiMax('');
              setExcludedRulesets([]); setIncludedRulesets([]);
            }}
            sx={{ height: 44, borderRadius: '10px', minWidth: 44 }}
          />
        </Box>
        {error && <Alert type="error" style={{ mt: 2 }}>{error}</Alert>}
      </Card>

      {loading && <Card title="Loading data…"><Loading text="Fetching price data and signals simultaneously…" /></Card>}

      {/* Price chart */}
      <Card
        title={`${ticker} ${interval} — price chart with signal overlays`}
        subtitle="Hover a buy/sell marker to reveal its divergence source line · drag to move through history · scroll or pinch to scale"
      >
        <Box sx={{ display:'flex', gap:1, mb:1.5, flexWrap:'wrap', alignItems:'center' }}>
          <Button
            size="small"
            variant="outlined"
            startIcon={<RestartAltIcon />}
            disabled={!chartReady}
            onClick={() => chartInst.current?.resetZoom()}
            sx={{ height:30, fontSize:11 }}
          >
            Reset zoom
          </Button>
          {selectedPoints.length > 0 && (
            <Box sx={{ px:1.5, py:0.4, borderRadius:'8px', bgcolor:'#eff6ff', border:'1px solid #bfdbfe', fontSize:11, fontWeight:700, color:'#1d4ed8' }}>
              {selectedPoints.length} point{selectedPoints.length!==1?'s':''} selected — click again to remove
            </Box>
          )}
          <Typography variant="caption" sx={{ color:'text.secondary' }}>
            Click a buy/sell marker to select it · click again to deselect · multiple selections show full candle data below.
          </Typography>
        </Box>
        <Box sx={{ position: 'relative', height: 700, cursor: chartReady ? 'crosshair' : 'default' }}>
          <canvas ref={chartRef} style={{ width:'100%', height:'100%', display:'block' }} />
          {!signals.length && !loading && (
            <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'text.disabled', fontSize: 13, pointerEvents: 'none', flexDirection: 'column', gap: 1 }}>
              <Typography sx={{ fontSize: 28, opacity: .2 }}>📈</Typography>
              <Typography variant="body2" color="text.disabled">Configure parameters and click Generate chart</Typography>
            </Box>
          )}
        </Box>
        {signals.length > 0 && (
          <Box sx={{ display: 'flex', gap: 2, mt: 1.5, flexWrap: 'wrap', px: 0.5, alignItems: 'center' }}>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              <Box component="span" sx={{ color: '#15803d', fontWeight: 700 }}>▲ Buy</Box> — green triangles
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              <Box component="span" sx={{ color: '#dc2626', fontWeight: 700 }}>▼ Sell</Box> — red triangles
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Larger triangle = higher confidence
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Plotted: <strong>{plotted.buy}</strong> buy · <strong>{plotted.sell}</strong> sell
              {filteredSignals.length < signals.length && (
                <Box component="span" sx={{ ml: 1, color: '#1d4ed8', fontWeight: 700 }}>
                  (filtered: {filteredSignals.length}/{signals.length})
                </Box>
              )}
            </Typography>
          </Box>
        )}
      </Card>

      {signals.length > 0 && !loading && (
        <>
          <MetricGrid metrics={[
            { label: 'Total signals', value: fmt.num(signals.length),                      color: 'blue',   sub: '' },
            { label: 'Buy signals',   value: signals.filter(s=>s.signal==='buy').length,   color: 'green' },
            { label: 'Sell signals',  value: signals.filter(s=>s.signal==='sell').length,  color: 'red' },
            { label: 'Avg confidence', value: stats?.avg_confidence?.toFixed(1) ?? '—',   color: 'purple' },
          ]} />

          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Grid item xs={12} md={6}>
              <Card title="📈 Buy — forward returns" subtitle="Return N candles after buy signal" accent="green">
                <HorizonsTable data={buyH} type="buy" />
              </Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card title="📉 Sell — forward returns" subtitle="Return N candles after sell signal" accent="red">
                <HorizonsTable data={sellH} type="sell" />
              </Card>
            </Grid>
          </Grid>

          <Card title="All signals" subtitle="Click any row to inspect full indicator snapshot" noPad>
            <Box sx={{ overflowX: 'auto', maxHeight: 580, overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr>
                    {['Date (UTC)', 'Signal', 'Close', 'Confidence', 'Ruleset', 'RSI', 'SRSI-K', 'ADX', 'BBP', 'BB status', 'Divergence', 'Div len', 'Div from candle'].map(h => (
                      <th key={h} style={{ textAlign: 'left', padding: '10px 14px', fontSize: 10, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: '#64748b', borderBottom: '2px solid #e0e5ef', whiteSpace: 'nowrap', position: 'sticky', top: 0, zIndex: 1, background: '#f7f9fc' }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {signals.map(s => {
                    const cd=s.candle_data||{},bb=cd.bb_data||{},div=cd.divergence_data||{},adx=cd.adx_data||{};
                    const isSel=selected?.id===s.id;
                    const fromTs = div.from_candle_ts_utc || div.from_candle_ts_pdt;
                    return (
                      <tr
                        key={s.id}
                        onClick={() => setSelected(isSel ? null : s)}
                        style={{ cursor:'pointer', background: isSel ? '#eef3ff' : 'transparent', borderBottom: '1px solid rgba(0,0,0,.04)', transition: 'background .1s' }}
                      >
                        <td style={{ padding: '8px 14px', fontFamily: MONO, fontSize: 11, whiteSpace: 'nowrap' }}>{fmt.ts(s.candle_close_ts)}</td>
                        <td style={{ padding: '8px 14px' }}><SignalBadge signal={s.signal} /></td>
                        <td style={{ padding: '8px 14px', fontFamily: MONO, fontSize: 12, fontWeight: 500 }}>${fmt.price(s.close)}</td>
                        <td style={{ padding: '8px 14px' }}><ConfBadge value={s.confidence} /></td>
                        <td style={{ padding: '8px 14px', fontFamily: MONO, fontSize: 12, color: '#1d4ed8' }}>{s.ruleset_number}</td>
                        <td style={{ padding: '8px 14px', fontFamily: MONO, fontSize: 12 }}>{cd.rsi?.toFixed(1)||'—'}</td>
                        <td style={{ padding: '8px 14px', fontFamily: MONO, fontSize: 12 }}>{cd.srsi_k?.toFixed(1)||'—'}</td>
                        <td style={{ padding: '8px 14px', fontFamily: MONO, fontSize: 12 }}>{adx.adx?.toFixed(1)||'—'}</td>
                        <td style={{ padding: '8px 14px', fontFamily: MONO, fontSize: 12, color: Number.isFinite(Number(bb.bbp)) && Number(bb.bbp) < 0 ? '#dc2626' : Number.isFinite(Number(bb.bbp)) && Number(bb.bbp) > 1 ? '#15803d' : undefined }}>{bb.bbp?.toFixed(3)||'—'}</td>
                        <td style={{ padding: '8px 14px', fontSize: 10, color: '#64748b', whiteSpace: 'nowrap' }}>{bb.candle_status?.replace(/_/g,' ')||'—'}</td>
                        <td style={{ padding: '8px 14px', fontSize: 12, fontWeight: 500, color: div.type==='bullish'?'#15803d':div.type==='bearish'?'#dc2626':'#94a3b8' }}>{div.type||'—'}</td>
                        <td style={{ padding: '8px 14px', fontFamily: MONO, fontSize: 12 }}>{div.length||'—'}</td>
                        <td style={{ padding: '8px 14px', fontFamily: MONO, fontSize: 11, whiteSpace: 'nowrap', color: '#64748b' }}>{fromTs ? fmt.ts(fromTs) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Box>
          </Card>
        </>
      )}

      {/* Multi-select candle detail panel */}
      {selectedPoints.length > 0 && (
        <SelectedCandlesPanel
          points={selectedPoints}
          sortBy={pointSortBy}
          onSortChange={setPointSortBy}
          onDelete={_id => setSelectedPoints(prev => prev.filter(p => p._id !== _id))}
          onClearAll={() => setSelectedPoints([])}
        />
      )}

      {/* Signal detail inspector */}
      {selected && (
        <Card
          title={`Signal detail — ${selected.ruleset_number} · ${selected.ruleset_name || ''}`}
          actions={
            <Button
              size="small"
              variant="outlined"
              startIcon={<CloseIcon sx={{ fontSize: 14 }} />}
              onClick={() => setSelected(null)}
              sx={{ fontSize: 11 }}
            >
              Close
            </Button>
          }
        >
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <Typography variant="caption" fontWeight={700} sx={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.09em', color: 'text.secondary', display: 'block', mb: 1.5 }}>
                Candle indicators
              </Typography>
              {[
                ['Signal',          <SignalBadge signal={selected.signal}/>],
                ['Close price',     `$${fmt.price(selected.close)}`],
                ['Confidence',      <ConfBadge value={selected.confidence}/>],
                ['Candle type',     selected.candle_data?.candle_type],
                ['RSI',             selected.candle_data?.rsi?.toFixed(2)],
                ['SRSI-K',          selected.candle_data?.srsi_k?.toFixed(2)],
                ['SRSI-D',          selected.candle_data?.srsi_d?.toFixed(2)],
                ['BB status',       selected.candle_data?.bb_data?.candle_status?.replace(/_/g,' ')],
                ['BBP (%B)',         selected.candle_data?.bb_data?.bbp?.toFixed(3)],
                ['BBB (bandwidth)', selected.candle_data?.bb_data?.bbb?.toFixed(3)],
                ['ADX',             selected.candle_data?.adx_data?.adx?.toFixed(1)],
                ['DI+',             selected.candle_data?.adx_data?.dip?.toFixed(1)],
                ['DI−',             selected.candle_data?.adx_data?.din?.toFixed(1)],
                ['Divergence',      selected.candle_data?.divergence_data?.type],
                ['Div length',      selected.candle_data?.divergence_data?.length],
                ['Div price chg%',  selected.candle_data?.divergence_data?.price_change_percent!=null ? `${selected.candle_data.divergence_data.price_change_percent.toFixed(2)}%` : null],
              ].map(([k,v]) => (
                <Box key={k} sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                  <Typography sx={{ fontSize: 12, color: 'text.secondary', minWidth: 130, flexShrink: 0 }}>{k}</Typography>
                  <Box sx={{ fontSize: 13, color: 'text.primary', fontWeight: 500 }}>{v ?? '—'}</Box>
                </Box>
              ))}
            </Grid>

            <Grid item xs={12} md={6}>
              {selected.candle_data?.divergence_data?.from_candle_data && (
                <>
                  <Typography variant="caption" fontWeight={700} sx={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.09em', color: 'text.secondary', display: 'block', mb: 1.5 }}>
                    Divergence from-candle
                  </Typography>
                  {[
                    ['Timestamp', fmt.ts(selected.candle_data.divergence_data.from_candle_ts_pdt||selected.candle_data.divergence_data.from_candle_ts_utc)],
                    ['Close',`$${fmt.price(selected.candle_data.divergence_data.from_candle_data.close)}`],
                    ['RSI',   selected.candle_data.divergence_data.from_candle_data.rsi?.toFixed(2)],
                    ['BB status', selected.candle_data.divergence_data.from_candle_data.bb_data?.candle_status?.replace(/_/g,' ')],
                    ['BBP',   selected.candle_data.divergence_data.from_candle_data.bb_data?.bbp?.toFixed(3)],
                  ].map(([k,v]) => (
                    <Box key={k} sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                      <Typography sx={{ fontSize: 12, color: 'text.secondary', minWidth: 100, flexShrink: 0 }}>{k}</Typography>
                      <Box sx={{ fontSize: 13, color: 'text.primary', fontWeight: 500 }}>{v ?? '—'}</Box>
                    </Box>
                  ))}
                  <Divider sx={{ my: 2 }} />
                </>
              )}

              <Typography variant="caption" fontWeight={700} sx={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.09em', color: 'text.secondary', display: 'block', mb: 1.5 }}>
                Future performance
              </Typography>
              <Box sx={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr>
                      {['Horizon', 'Return%', 'Max gain', 'Max loss'].map(h => (
                        <th key={h} style={{ textAlign: h === 'Horizon' ? 'left' : 'right', padding: '8px 12px', fontSize: 10, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: '#64748b', borderBottom: '2px solid #e0e5ef' }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {RETURN_HORIZONS.map(h => {
                      const hd=selected.candle_data?.future_performance_data?.horizons?.[`${h}_candles`];
                      const pm=hd?.price_movement||{};
                      return (
                        <tr key={h} style={{ borderBottom: '1px solid rgba(0,0,0,.04)' }}>
                          <td style={{ padding: '7px 12px', fontFamily: MONO, fontWeight: 600, color: '#0f172a' }}>{h}c</td>
                          <td style={{ padding: '7px 12px', textAlign: 'right', fontFamily: MONO, color: pm.final_return_percent>0?'#15803d':pm.final_return_percent<0?'#dc2626':'#94a3b8', fontWeight: 600 }}>
                            {pm.final_return_percent!=null?`${pm.final_return_percent.toFixed(2)}%`:'—'}
                          </td>
                          <td style={{ padding: '7px 12px', textAlign: 'right', fontFamily: MONO, color: '#15803d' }}>
                            {pm.max_gain_percent!=null?`${pm.max_gain_percent.toFixed(2)}%`:'—'}
                          </td>
                          <td style={{ padding: '7px 12px', textAlign: 'right', fontFamily: MONO, color: '#dc2626' }}>
                            {pm.max_loss_percent!=null?`${pm.max_loss_percent.toFixed(2)}%`:'—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </Box>
            </Grid>
          </Grid>
        </Card>
      )}
    </Box>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Selected Candles Panel — DataViewer-style table for chart-clicked points
// ─────────────────────────────────────────────────────────────────────────────
const f2s  = v => (v == null || Number.isNaN(Number(v))) ? '—' : Number(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fp2s = v => (v == null || Number.isNaN(Number(v))) ? '—' : Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fpcs = v => (v == null || Number.isNaN(Number(v))) ? '—' : `${Number(v).toFixed(2)}%`;

function CandleSparkline({ open, high, low, close }) {
  const ref = useRef(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const o = Number(open), h = Number(high), l = Number(low), c = Number(close);
    const color = c >= o ? '#16a34a' : '#dc2626';
    const range = (h - l) || 1; const W = 48, H = 28;
    const yOf = p => ((h - p) / range * H);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = color; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    ctx.fillStyle = color;
    const by = Math.min(yOf(o), yOf(c)), bh = Math.abs(yOf(o) - yOf(c)) || 1;
    ctx.fillRect(W / 2 - 5, by, 10, bh);
  }, [open, high, low, close]);
  return <canvas ref={ref} width={48} height={28} style={{ display: 'block', margin: '0 auto' }} />;
}

const SORT_OPTIONS = [
  { value: 'date_asc',   label: 'Date ↑' },
  { value: 'date_desc',  label: 'Date ↓' },
  { value: 'price_asc',  label: 'Price ↑' },
  { value: 'price_desc', label: 'Price ↓' },
];

// Shared table styles matching DataViewer
const selThBase = { padding:'7px 10px', fontWeight:700, fontSize:10.5, letterSpacing:'.03em', borderBottom:'1px solid #e2e8f0', borderRight:'1px solid #e2e8f0', whiteSpace:'nowrap', userSelect:'none', position:'sticky', background:'#f7f9fc' };
const selGrpTh  = { ...selThBase, textAlign:'center', padding:'5px 10px' };
const selColTh  = { ...selThBase, textAlign:'center', fontWeight:600, fontSize:10, color:'#475569', top:27 };
const selTd     = { padding:'5px 9px', fontSize:11.5, borderRight:'1px solid #f1f5f9', textAlign:'center', color:'#334155', whiteSpace:'nowrap' };

function SelectedCandlesPanel({ points, sortBy, onSortChange, onDelete, onClearAll }) {
  const sorted = useMemo(() => {
    const arr = [...points];
    if (sortBy === 'date_asc')   return arr.sort((a,b) => parseTsMs(a.candle_close_ts) - parseTsMs(b.candle_close_ts));
    if (sortBy === 'date_desc')  return arr.sort((a,b) => parseTsMs(b.candle_close_ts) - parseTsMs(a.candle_close_ts));
    if (sortBy === 'price_asc')  return arr.sort((a,b) => parsePrice(a.data?.close) - parsePrice(b.data?.close));
    if (sortBy === 'price_desc') return arr.sort((a,b) => parsePrice(b.data?.close) - parsePrice(a.data?.close));
    return arr;
  }, [points, sortBy]);

  const downloadJSON = () => {
    const blob = new Blob([JSON.stringify(sorted.map(p => ({ id: p.id, candle_close_ts: p.candle_close_ts, signal: p.signal || null, confidence: p.confidence || null, ruleset_number: p.ruleset_number || null, ...p.data })), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `selected_candles_${new Date().toISOString().split('T')[0]}.json`;
    a.click(); URL.revokeObjectURL(url);
  };

  return (
    <Box sx={{ mb: 2, borderRadius: '14px', border: '2px solid #f59e0b', overflow: 'hidden', boxShadow: '0 2px 12px rgba(245,158,11,.15)' }}>
      {/* Header bar */}
      <Box sx={{ display:'flex', alignItems:'center', justifyContent:'space-between', px:2.5, py:1.5, bgcolor:'#f59e0b', flexWrap:'wrap', gap:1 }}>
        <Box>
          <Typography sx={{ fontSize:14, fontWeight:800, color:'#fff' }}>
            🔍 Selected Data Points ({points.length})
          </Typography>
          <Typography sx={{ fontSize:11, color:'rgba(255,255,255,.85)' }}>
            Click anywhere on the chart to add/remove — click again to deselect
          </Typography>
        </Box>
        <Box sx={{ display:'flex', gap:1 }}>
          <Box onClick={downloadJSON} sx={{ px:1.75, py:0.75, borderRadius:'8px', cursor:'pointer', fontSize:11, fontWeight:700, bgcolor:'rgba(255,255,255,.2)', color:'#fff', border:'1.5px solid rgba(255,255,255,.4)', '&:hover':{ bgcolor:'rgba(255,255,255,.3)' }, display:'flex', alignItems:'center', gap:0.5 }}>
            ↓ Download JSON
          </Box>
          <Box onClick={onClearAll} sx={{ px:1.75, py:0.75, borderRadius:'8px', cursor:'pointer', fontSize:11, fontWeight:700, bgcolor:'rgba(255,255,255,.15)', color:'#fff', border:'1.5px solid rgba(255,255,255,.35)', '&:hover':{ bgcolor:'rgba(220,38,38,.5)' }, display:'flex', alignItems:'center', gap:0.5 }}>
            🗑 Clear Selected
          </Box>
        </Box>
      </Box>

      {/* Sort bar */}
      <Box sx={{ display:'flex', gap:1, px:2.5, py:1.25, bgcolor:'#fffbeb', borderBottom:'1.5px solid #fde68a', alignItems:'center', flexWrap:'wrap' }}>
        <Typography sx={{ fontSize:10, fontWeight:800, textTransform:'uppercase', letterSpacing:'.08em', color:'#92400e', mr:0.5 }}>Sort</Typography>
        {SORT_OPTIONS.map(opt => (
          <Box key={opt.value} onClick={() => onSortChange(opt.value)} sx={{
            px:1.5, py:0.5, borderRadius:'8px', cursor:'pointer', fontSize:11, fontWeight:700,
            bgcolor: sortBy===opt.value ? '#b45309' : '#fff',
            color:   sortBy===opt.value ? '#fff'    : '#92400e',
            border: `1.5px solid ${sortBy===opt.value ? '#b45309' : '#fde68a'}`,
            transition:'all .12s', '&:hover':{ borderColor:'#b45309' },
          }}>{opt.label}</Box>
        ))}
      </Box>

      {/* DataViewer-style table */}
      <Box sx={{ overflowX:'auto', maxHeight:520, overflowY:'auto' }}>
        <table style={{ fontSize:11.5, borderCollapse:'collapse', width:'max-content' }}>
          <thead>
            {/* Group row */}
            <tr>
              <th rowSpan={2} style={{ ...selThBase, top:0, zIndex:4, textAlign:'center' }}>Del</th>
              <th rowSpan={2} style={{ ...selThBase, top:0, zIndex:4, textAlign:'center' }}>ID</th>
              <th rowSpan={2} style={{ ...selThBase, top:0, zIndex:4, textAlign:'center', borderRight:'2px solid #c4cdd9' }}>Candle Close</th>
              <th rowSpan={2} style={{ ...selThBase, top:0, zIndex:4, textAlign:'center', borderRight:'2px solid #c4cdd9' }}>Candle</th>
              <th rowSpan={2} style={{ ...selThBase, top:0, zIndex:4, textAlign:'center', borderRight:'2px solid #c4cdd9' }}>Signal</th>
              <th colSpan={7} style={{ ...selGrpTh, top:0, background:'#eff6ff', color:'#1d4ed8', borderRight:'2px solid #c4cdd9' }}>Price (OHLC)</th>
              <th colSpan={3} style={{ ...selGrpTh, top:0, background:'#f5f3ff', color:'#6d28d9', borderRight:'2px solid #c4cdd9' }}>Oscillators</th>
              <th rowSpan={2} style={{ ...selThBase, top:0, zIndex:4, textAlign:'center', borderRight:'2px solid #c4cdd9' }}>Volume</th>
              <th colSpan={6} style={{ ...selGrpTh, top:0, background:'#fefce8', color:'#854d0e', borderRight:'2px solid #c4cdd9' }}>Bollinger Bands</th>
              <th colSpan={4} style={{ ...selGrpTh, top:0, background:'#f0fdf4', color:'#15803d', borderRight:'2px solid #c4cdd9' }}>ADX Data</th>
              <th colSpan={3} style={{ ...selGrpTh, top:0, background:'#fff7ed', color:'#c2410c', borderRight:'2px solid #c4cdd9' }}>Divergence</th>
              <th colSpan={7} style={{ ...selGrpTh, top:0, background:'#f0fdfa', color:'#0d9488' }}>Future Perf</th>
            </tr>
            {/* Column name row */}
            <tr>
              {/* OHLC */}
              <th style={{ ...selColTh, top:27 }}>Open</th>
              <th style={{ ...selColTh, top:27 }}>High</th>
              <th style={{ ...selColTh, top:27 }}>Low</th>
              <th style={{ ...selColTh, top:27 }}>Close</th>
              <th style={{ ...selColTh, top:27 }}>Color</th>
              <th style={{ ...selColTh, top:27 }}>Chg%</th>
              <th style={{ ...selColTh, top:27, borderRight:'2px solid #c4cdd9' }}>Type</th>
              {/* Oscillators */}
              <th style={{ ...selColTh, top:27 }}>RSI</th>
              <th style={{ ...selColTh, top:27 }}>SRSI-K</th>
              <th style={{ ...selColTh, top:27, borderRight:'2px solid #c4cdd9' }}>SRSI-D</th>
              {/* BB */}
              <th style={{ ...selColTh, top:27 }}>BBL</th>
              <th style={{ ...selColTh, top:27 }}>BBM</th>
              <th style={{ ...selColTh, top:27 }}>BBU</th>
              <th style={{ ...selColTh, top:27 }}>BBB</th>
              <th style={{ ...selColTh, top:27 }}>BBP</th>
              <th style={{ ...selColTh, top:27, borderRight:'2px solid #c4cdd9' }}>Status</th>
              {/* ADX */}
              <th style={{ ...selColTh, top:27 }}>ADX</th>
              <th style={{ ...selColTh, top:27 }}>DI+</th>
              <th style={{ ...selColTh, top:27 }}>DI-</th>
              <th style={{ ...selColTh, top:27, borderRight:'2px solid #c4cdd9' }}>DX</th>
              {/* Divergence */}
              <th style={{ ...selColTh, top:27 }}>Type</th>
              <th style={{ ...selColTh, top:27 }}>Len</th>
              <th style={{ ...selColTh, top:27, borderRight:'2px solid #c4cdd9' }}>Chg%</th>
              {/* Future perf */}
              {[6,12,18,24,48,60,72].map(h => (
                <th key={h} style={{ ...selColTh, top:27 }}>{h}c</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((entry, i) => {
              const d   = entry.data || {};
              const bb  = d.bb_data || {};
              const adx = d.adx_data || {};
              const dv  = d.divergence_data || {};
              const bbpNum = Number(bb.bbp);
              const rowBg = entry.isSignal
                ? (entry.signal === 'buy' ? 'rgba(21,128,61,.06)' : 'rgba(220,38,38,.06)')
                : (i % 2 === 0 ? '#fff' : '#f8fafc');

              const fpH = h => {
                const hd = d.future_performance_data?.horizons?.[`${h}_candles`];
                if (!hd?.available) return { val:'—', color:'#94a3b8' };
                const v = hd.price_movement?.final_return_percent;
                if (v == null) return { val:'—', color:'#94a3b8' };
                return { val:(v>0?'+':'')+v.toFixed(2)+'%', color:v>0?'#15803d':v<0?'#dc2626':'#94a3b8' };
              };

              return (
                <tr key={entry._id} style={{ background:rowBg, borderBottom:'1px solid #f1f5f9' }}>
                  {/* Delete */}
                  <td style={{ ...selTd, padding:'4px 8px' }}>
                    <Box onClick={() => onDelete(entry._id)} sx={{
                      width:22, height:22, borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center',
                      cursor:'pointer', bgcolor:'#f1f5f9', color:'#94a3b8', fontSize:12, fontWeight:700, mx:'auto',
                      border:'1px solid #e2e8f0', '&:hover':{ bgcolor:'#fee2e2', color:'#dc2626', borderColor:'#fca5a5' }, transition:'all .12s',
                    }}>✕</Box>
                  </td>
                  {/* ID */}
                  <td style={{ ...selTd, fontFamily:MONO, fontSize:10.5, color:'#94a3b8' }}>{entry.id}</td>
                  {/* Candle Close */}
                  <td style={{ ...selTd, fontSize:11, whiteSpace:'nowrap', borderRight:'2px solid #e2e8f0' }}>
                    {expandedDate(entry.candle_close_ts)}
                  </td>
                  {/* Sparkline */}
                  <td style={{ ...selTd, padding:'3px 8px', borderRight:'2px solid #e2e8f0' }}>
                    <CandleSparkline open={d.open} high={d.high} low={d.low} close={d.close} />
                  </td>
                  {/* Signal badge */}
                  <td style={{ ...selTd, borderRight:'2px solid #e2e8f0' }}>
                    {entry.isSignal ? (
                      <Box sx={{ display:'inline-flex', px:0.875, py:0.2, borderRadius:'6px', fontSize:10, fontWeight:800,
                        bgcolor:entry.signal==='buy'?'#f0fdf4':'#fef2f2', color:entry.signal==='buy'?'#15803d':'#dc2626' }}>
                        {entry.signal==='buy'?'▲ BUY':'▼ SELL'}
                      </Box>
                    ) : (
                      <Typography sx={{ fontSize:10, color:'#94a3b8' }}>—</Typography>
                    )}
                  </td>
                  {/* OHLC */}
                  <td style={{ ...selTd, fontFamily:MONO }}>{fp2s(d.open)}</td>
                  <td style={{ ...selTd, fontFamily:MONO }}>{fp2s(d.high)}</td>
                  <td style={{ ...selTd, fontFamily:MONO }}>{fp2s(d.low)}</td>
                  <td style={{ ...selTd, fontFamily:MONO, fontWeight:600 }}>{fp2s(d.close)}</td>
                  <td style={{ ...selTd, color:d.candle_color==='green'?'#15803d':'#dc2626', fontWeight:600, fontSize:10 }}>{d.candle_color||'—'}</td>
                  <td style={{ ...selTd, color:d.percent_change>=0?'#15803d':'#dc2626' }}>{fpcs(d.percent_change)}</td>
                  <td style={{ ...selTd, fontSize:10.5, borderRight:'2px solid #e2e8f0', color:d.candle_type?.includes('bullish')?'#15803d':d.candle_type?.includes('bearish')?'#dc2626':'#64748b' }}>{d.candle_type||'—'}</td>
                  {/* Oscillators */}
                  <td style={{ ...selTd, fontFamily:MONO }}>{f2s(d.rsi)}</td>
                  <td style={{ ...selTd, fontFamily:MONO }}>{f2s(d.srsi_k)}</td>
                  <td style={{ ...selTd, fontFamily:MONO, borderRight:'2px solid #e2e8f0' }}>{f2s(d.srsi_d)}</td>
                  {/* Volume */}
                  <td style={{ ...selTd, fontFamily:MONO, borderRight:'2px solid #e2e8f0' }}>{Number.isFinite(Number(d.volume))?Number(d.volume).toLocaleString():'—'}</td>
                  {/* BB */}
                  <td style={{ ...selTd, fontFamily:MONO }}>{fp2s(bb.bbl)}</td>
                  <td style={{ ...selTd, fontFamily:MONO }}>{fp2s(bb.bbm)}</td>
                  <td style={{ ...selTd, fontFamily:MONO }}>{fp2s(bb.bbu)}</td>
                  <td style={{ ...selTd, fontFamily:MONO }}>{f2s(bb.bbb)}</td>
                  <td style={{ ...selTd, fontFamily:MONO, color:Number.isFinite(bbpNum)&&bbpNum<0?'#dc2626':Number.isFinite(bbpNum)&&bbpNum>1?'#15803d':undefined }}>{f2s(bb.bbp)}</td>
                  <td style={{ ...selTd, fontSize:10, whiteSpace:'nowrap', borderRight:'2px solid #e2e8f0', color:'#64748b' }}>{bb.candle_status?.replace(/_/g,' ')||'—'}</td>
                  {/* ADX */}
                  <td style={{ ...selTd, fontFamily:MONO }}>{f2s(adx.adx)}</td>
                  <td style={{ ...selTd, fontFamily:MONO, color:'#15803d' }}>{f2s(adx.dip)}</td>
                  <td style={{ ...selTd, fontFamily:MONO, color:'#dc2626' }}>{f2s(adx.din)}</td>
                  <td style={{ ...selTd, fontFamily:MONO, borderRight:'2px solid #e2e8f0' }}>{f2s(adx.dx)}</td>
                  {/* Divergence */}
                  <td style={{ ...selTd, color:dv.type==='bullish'?'#15803d':dv.type==='bearish'?'#dc2626':'#94a3b8', fontWeight:600 }}>{dv.type||'—'}</td>
                  <td style={{ ...selTd, fontFamily:MONO }}>{dv.length||'—'}</td>
                  <td style={{ ...selTd, fontFamily:MONO, borderRight:'2px solid #e2e8f0', color:dv.price_change_percent>0?'#15803d':dv.price_change_percent<0?'#dc2626':undefined }}>{dv.price_change_percent!=null?dv.price_change_percent+'%':'—'}</td>
                  {/* Future Perf */}
                  {[6,12,18,24,48,60,72].map(h => {
                    const { val, color } = fpH(h);
                    return <td key={h} style={{ ...selTd, fontFamily:MONO, color }}>{val}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Box>
    </Box>
  );
}
