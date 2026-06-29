// pages/DataAnalysis.jsx

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  Box, Button, CircularProgress, Typography, Paper, Tooltip, Chip,
} from '@mui/material';
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';

import { API } from '../api';
import { PageHeader, Card, Alert } from '../components/UI';

const MONO = "'JetBrains Mono','Fira Code',monospace";

const STATUS_STYLE = {
  full:    { bg: '#f0fdf4', border: '#86efac', text: '#15803d', badge: '#22c55e', label: 'Full'    },
  partial: { bg: '#fffbeb', border: '#fcd34d', text: '#92400e', badge: '#f59e0b', label: 'Partial' },
  short:   { bg: '#fff1f2', border: '#fca5a5', text: '#991b1b', badge: '#ef4444', label: 'Short'   },
  no_data: { bg: '#f8fafc', border: '#e2e8f0', text: '#94a3b8', badge: '#94a3b8', label: 'No data' },
  error:   { bg: '#fdf4ff', border: '#e879f9', text: '#86198f', badge: '#d946ef', label: 'Error'   },
};

function fmtDate(isoStr) {
  if (!isoStr) return '—';
  return new Date(isoStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtYears(y) {
  if (y == null || y === 0) return '—';
  return `${y} yrs`;
}

function fmtMissing(days, years) {
  if (!days || days <= 0) return null;
  if (years >= 1) return `↓ ${years} yrs missing`;
  return `↓ ${days}d missing`;
}

// ── Summary bar ───────────────────────────────────────────────────────────────

function SummaryBar({ matrix, tickers, timeframes }) {
  let total = 0, full = 0, partial = 0, short = 0, noData = 0;
  for (const t of tickers) {
    for (const tf of timeframes) {
      const cell = matrix?.[t]?.timeframes?.[tf];
      total++;
      if (!cell)                     { noData++;  continue; }
      if (cell.status === 'full')    { full++;    continue; }
      if (cell.status === 'partial') { partial++; continue; }
      if (cell.status === 'short')   { short++;   continue; }
      noData++;
    }
  }
  const metrics = [
    { label: 'Full coverage',  val: full,    color: STATUS_STYLE.full    },
    { label: 'Partial (<1yr)', val: partial, color: STATUS_STYLE.partial },
    { label: 'Short (>1yr)',   val: short,   color: STATUS_STYLE.short   },
    { label: 'No data',        val: noData,  color: STATUS_STYLE.no_data },
  ];
  return (
    <Box sx={{ display: 'flex', gap: 2, mb: 2.5, flexWrap: 'wrap' }}>
      {metrics.map(m => (
        <Paper key={m.label} variant="outlined" sx={{
          flex: '1 1 140px', borderRadius: 2, p: 2,
          borderColor: m.color.border, bgcolor: m.color.bg,
        }}>
          <Typography sx={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.07em', color: m.color.text, mb: 0.5 }}>
            {m.label}
          </Typography>
          <Typography sx={{ fontSize: 26, fontWeight: 800, fontFamily: MONO, color: m.color.text, lineHeight: 1.1 }}>
            {m.val}
          </Typography>
          <Typography sx={{ fontSize: 10, color: m.color.text, opacity: 0.7 }}>of {total} cells</Typography>
        </Paper>
      ))}
    </Box>
  );
}

// ── Cell tooltip ──────────────────────────────────────────────────────────────

function CellTooltip({ cell, ticker, tfLabel, rowMaxYears, rowMaxTf }) {
  if (!cell) return null;
  const s = STATUS_STYLE[cell.status] || STATUS_STYLE.no_data;
  return (
    <Box sx={{ p: 0.5, minWidth: 240 }}>
      <Typography sx={{ fontWeight: 700, fontSize: 13, mb: 1 }}>{ticker} · {tfLabel}</Typography>
      {cell.has_data ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 12px', fontSize: 12 }}>
          <span style={{ color: '#64748b' }}>First candle</span>
          <span style={{ fontFamily: MONO, fontWeight: 600 }}>{fmtDate(cell.first_candle)}</span>
          <span style={{ color: '#64748b' }}>Last candle</span>
          <span style={{ fontFamily: MONO, fontWeight: 600 }}>{fmtDate(cell.last_candle)}</span>
          <span style={{ color: '#64748b' }}>Total candles</span>
          <span style={{ fontFamily: MONO, fontWeight: 600 }}>{cell.total_candles?.toLocaleString()}</span>
          <span style={{ color: '#64748b' }}>Span</span>
          <span style={{ fontFamily: MONO, fontWeight: 600 }}>{cell.span_days}d ({fmtYears(cell.span_years)})</span>
          {cell.is_row_max ? (
            <>
              <span style={{ color: '#15803d', fontWeight: 700 }}>★ Benchmark</span>
              <span style={{ fontFamily: MONO, fontSize: 11, color: '#15803d' }}>Longest data for this ticker</span>
            </>
          ) : cell.missing_days > 0 && (
            <>
              <span style={{ color: '#ef4444', fontWeight: 700 }}>Missing vs {rowMaxTf}</span>
              <span style={{ fontFamily: MONO, fontWeight: 700, color: '#ef4444' }}>
                {cell.missing_days}d ({fmtYears(cell.missing_years)})
              </span>
              <span style={{ color: '#64748b' }}>Benchmark</span>
              <span style={{ fontFamily: MONO, fontWeight: 600 }}>{fmtYears(rowMaxYears)} ({rowMaxTf})</span>
            </>
          )}
        </Box>
      ) : (
        <Typography sx={{ fontSize: 12, color: '#94a3b8' }}>
          {cell.error ? `Error: ${cell.error}` : 'No data for this ticker / timeframe'}
          {cell.missing_years > 0 && (
            <span style={{ display: 'block', color: '#ef4444', fontWeight: 700, marginTop: 4 }}>
              Up to {fmtYears(cell.missing_years)} of data missing
            </span>
          )}
        </Typography>
      )}
      <Box sx={{ mt: 1.5, px: 1, py: 0.4, borderRadius: 1, display: 'inline-block', bgcolor: s.bg, border: `1px solid ${s.border}` }}>
        <Typography sx={{ fontSize: 11, fontWeight: 700, color: s.text }}>{s.label}</Typography>
      </Box>
    </Box>
  );
}

// ── Matrix table ──────────────────────────────────────────────────────────────

function MatrixTable({ result }) {
  const { matrix, tickers, timeframes } = result;
  const tfValues = timeframes.map(t => t.value);

  const tdBase = {
    border: '1px solid #e2e8f0',
    padding: '6px 10px',
    fontSize: 12,
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
  };

  return (
    <Box sx={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 600 }}>
        <thead>
          <tr>
            {/* Ticker header */}
            <th style={{
              ...tdBase, background: '#f1f5f9', textAlign: 'left',
              fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '.07em', color: '#64748b', minWidth: 120,
              position: 'sticky', left: 0, zIndex: 2,
            }}>
              Ticker
            </th>
            {/* Benchmark header */}
            <th style={{
              ...tdBase, background: '#f1f5f9', textAlign: 'center',
              fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '.07em', color: '#64748b', minWidth: 110,
            }}>
              Benchmark
              <br />
              <span style={{ fontFamily: MONO, fontSize: 9, fontWeight: 500, color: '#94a3b8', textTransform: 'none', letterSpacing: 0 }}>
                max span (tf)
              </span>
            </th>
            {/* Timeframe headers — display_name shown here */}
            {timeframes.map(tf => (
              <th key={tf.value} style={{
                ...tdBase, background: '#f1f5f9', textAlign: 'center',
                fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
                letterSpacing: '.07em', color: '#64748b', minWidth: 140,
              }}>
                {tf.display_name}
                <br />
                <span style={{
                  fontFamily: MONO, fontSize: 9, fontWeight: 500,
                  color: '#94a3b8', textTransform: 'none', letterSpacing: 0,
                }}>
                  {tf.value}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tickers.map((ticker, ri) => {
            const tickerData = matrix?.[ticker];
            const rowBg       = ri % 2 === 0 ? '#fff' : '#f8fafc';
            const rowBgSticky = ri % 2 === 0 ? '#f8fafc' : '#f1f5f9';

            return (
              <tr key={ticker} style={{ background: rowBg }}>
                {/* Ticker label */}
                <td style={{
                  ...tdBase, fontFamily: MONO, fontWeight: 700, fontSize: 13,
                  color: '#0f172a', background: rowBgSticky,
                  position: 'sticky', left: 0, zIndex: 1,
                }}>
                  {ticker}
                </td>

                {/* Benchmark cell */}
                <td style={{ ...tdBase, textAlign: 'center', background: '#f8fafc' }}>
                  {tickerData?.row_max_tf ? (
                    <>
                      <Box sx={{
                        display: 'inline-block', px: 1, py: 0.3, borderRadius: 1,
                        bgcolor: '#dbeafe', border: '1px solid #93c5fd',
                        fontFamily: MONO, fontWeight: 800, fontSize: 12, color: '#1d4ed8', mb: 0.3,
                      }}>
                        {fmtYears(tickerData.row_max_years)}
                      </Box>
                      <br />
                      <span style={{ fontFamily: MONO, fontSize: 10, color: '#64748b' }}>
                        via {tickerData.row_max_tf}
                      </span>
                    </>
                  ) : (
                    <span style={{ fontSize: 11, color: '#94a3b8', fontStyle: 'italic' }}>No data</span>
                  )}
                </td>

                {/* Per-timeframe cells */}
                {tfValues.map(tfVal => {
                  const tf           = timeframes.find(t => t.value === tfVal);
                  const cell         = tickerData?.timeframes?.[tfVal];
                  const s            = STATUS_STYLE[cell?.status] || STATUS_STYLE.no_data;
                  const missingLabel = cell ? fmtMissing(cell.missing_days, cell.missing_years) : null;

                  return (
                    <Tooltip
                      key={tfVal}
                      title={
                        <CellTooltip
                          cell={cell}
                          ticker={ticker}
                          tfLabel={tf?.display_name || tfVal}
                          rowMaxYears={tickerData?.row_max_years}
                          rowMaxTf={tickerData?.row_max_tf}
                        />
                      }
                      placement="top"
                      arrow
                      componentsProps={{
                        tooltip: {
                          sx: {
                            bgcolor: '#fff', color: '#0f172a',
                            border: '1px solid #e2e8f0',
                            boxShadow: '0 4px 16px rgba(0,0,0,.12)',
                            borderRadius: 2, maxWidth: 300,
                          },
                        },
                        arrow: { sx: { color: '#e2e8f0' } },
                      }}
                    >
                      <td style={{
                        ...tdBase,
                        textAlign: 'center',
                        background: s.bg,
                        cursor: 'default',
                        borderColor: cell?.is_row_max ? '#86efac' : s.border,
                        outline: cell?.is_row_max ? '2px solid #22c55e' : 'none',
                        outlineOffset: -2,
                      }}>
                        {cell?.has_data ? (
                          <>
                            <Box sx={{
                              display: 'inline-block', px: 0.9, py: 0.15, borderRadius: 1,
                              bgcolor: cell.is_row_max ? '#22c55e' : s.badge,
                              color: '#fff', fontFamily: MONO, fontWeight: 800, fontSize: 12,
                              mb: 0.4, minWidth: 52,
                            }}>
                              {fmtYears(cell.span_years)}
                            </Box>
                            <br />
                            <span style={{ fontFamily: MONO, fontSize: 10, color: s.text, display: 'block', lineHeight: 1.5 }}>
                              {fmtDate(cell.first_candle)}
                            </span>
                            <span style={{ fontFamily: MONO, fontSize: 10, color: s.text, display: 'block' }}>
                              → {fmtDate(cell.last_candle)}
                            </span>
                            {missingLabel && (
                              <span style={{
                                display: 'inline-block', marginTop: 3,
                                fontSize: 10, fontFamily: MONO,
                                color: STATUS_STYLE.short.text, fontWeight: 700,
                              }}>
                                {missingLabel}
                              </span>
                            )}
                            {cell.is_row_max && (
                              <span style={{ display: 'block', fontSize: 10, color: '#15803d', fontWeight: 700, marginTop: 2 }}>
                                ★ benchmark
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span style={{ fontSize: 11, color: s.text, fontStyle: 'italic', display: 'block' }}>
                              {cell?.status === 'error' ? 'Error' : 'No data'}
                            </span>
                            {cell?.missing_years > 0 && (
                              <span style={{ fontSize: 10, fontFamily: MONO, color: STATUS_STYLE.short.text, fontWeight: 700, display: 'block', marginTop: 2 }}>
                                ↓ {fmtYears(cell.missing_years)} missing
                              </span>
                            )}
                          </>
                        )}
                      </td>
                    </Tooltip>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Box>
  );
}

// ── Legend ────────────────────────────────────────────────────────────────────

function Legend() {
  const items = [
    { ...STATUS_STYLE.full,    desc: "Within 30 days of this ticker's max span"   },
    { ...STATUS_STYLE.partial, desc: "30 days – 1 year behind this ticker's max"  },
    { ...STATUS_STYLE.short,   desc: "More than 1 year behind this ticker's max"  },
    { ...STATUS_STYLE.no_data, desc: 'No candle data for this ticker / timeframe' },
  ];
  return (
    <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', pt: 1 }}>
      {items.map(it => (
        <Box key={it.label} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <Box sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: it.badge, flexShrink: 0 }} />
          <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
            <strong>{it.label}</strong> — {it.desc}
          </Typography>
        </Box>
      ))}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <Box sx={{ width: 12, height: 12, borderRadius: 1, border: '2px solid #22c55e', bgcolor: '#f0fdf4', flexShrink: 0 }} />
        <Typography sx={{ fontSize: 11.5, color: 'text.secondary' }}>
          <strong>★ Benchmark</strong> — the longest timeframe for that ticker (row reference)
        </Typography>
      </Box>
    </Box>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function DataAnalysis({ isActive }) {
  const [loading,    setLoading]    = useState(false);
  const [initLoading, setInitLoading] = useState(true);  // true until first scan completes
  const [result,     setResult]     = useState(null);
  const [error,      setError]      = useState('');
  const [previewTickers,    setPreviewTickers]    = useState([]);
  const [previewTimeframes, setPreviewTimeframes] = useState([]);
  const run = useCallback(async () => {
    setLoading(true); setError(''); setResult(null);
    try {
      const res  = await fetch(API.dataMatrix);
      const data = await res.json();
      if (!res.ok || data.status !== 'success') throw new Error(data.message || `HTTP ${res.status}`);
      setResult(data);
      setPreviewTickers(data.tickers);
      setPreviewTimeframes(data.timeframes);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
      setInitLoading(false);
    }
  }, []);

  // Re-run scan every time the page becomes active so new assets/timeframes are always reflected
  useEffect(() => {
    if (isActive === false) return;
    void run();
  }, [isActive, run]);

  // Decide what to show in the chips row
  const displayTickers    = result ? result.tickers    : previewTickers;
  const displayTimeframes = result ? result.timeframes : previewTimeframes;

  return (
    <Box sx={{ p: 3, maxWidth: 1600, mx: 'auto' }}>
      <PageHeader
        title="Data Analysis"
        sub="Coverage matrix — each ticker's timeframes compared against its own longest data span to reveal missing history"
      />

      {/* Settings card */}
      <Card title="Settings">
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>

          {/* Run button row */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
            <Button
              variant="contained"
              onClick={() => void run()}
              disabled={loading}
              startIcon={loading ? <CircularProgress size={16} color="inherit" /> : <AssessmentOutlinedIcon />}
              sx={{ height: 38, minWidth: 200 }}
            >
              {loading ? 'Scanning…' : 'Run Coverage Scan'}
            </Button>
            <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic' }}>
              Tickers &amp; timeframes are loaded automatically from your Assets &amp; Timeframes configuration
            </Typography>
          </Box>

          {/* Ticker + timeframe preview chips — show on load, always visible */}
          {initLoading ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <CircularProgress size={13} thickness={4} />
              <Typography variant="caption" color="text.disabled">Loading assets…</Typography>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
              {/* Ticker chips */}
              {displayTickers.map(t => (
                <Chip
                  key={t}
                  label={t}
                  size="small"
                  variant="outlined"
                  sx={{ fontFamily: MONO, fontWeight: 700, fontSize: 11 }}
                />
              ))}

              {displayTickers.length > 0 && displayTimeframes.length > 0 && (
                <Typography variant="caption" color="text.disabled" sx={{ mx: 0.5 }}>×</Typography>
              )}

              {/* Timeframe chips */}
              {displayTimeframes.map(tf => (
                <Chip
                  key={tf.value}
                  label={tf.display_name || tf.value}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ fontFamily: MONO, fontWeight: 700, fontSize: 11 }}
                />
              ))}

              {displayTickers.length === 0 && displayTimeframes.length === 0 && (
                <Typography variant="caption" color="text.disabled">
                  No assets or timeframes configured yet
                </Typography>
              )}
            </Box>
          )}

          {error && <Alert type="error">{error}</Alert>}
        </Box>
      </Card>

      {/* Results */}
      {result && (
        <>
          <SummaryBar
            matrix={result.matrix}
            tickers={result.tickers}
            timeframes={result.timeframes.map(t => t.value)}
          />

          <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden', mb: 2.5 }}>
            <Box sx={{
              px: 2.5, py: 1.5, bgcolor: 'grey.50',
              borderBottom: '1px solid', borderColor: 'divider',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2,
            }}>
              <Box>
                <Typography fontWeight={700} sx={{ fontSize: 14 }}>Coverage Matrix</Typography>
                <Typography variant="caption" color="text.secondary">
                  Each cell is compared against that ticker's own longest timeframe (★ benchmark). Hover any cell for full detail.
                </Typography>
              </Box>
            </Box>
            <MatrixTable result={result} />
          </Paper>

          <Card title="Legend" style={{ mb: 0 }}>
            <Legend />
          </Card>
        </>
      )}
    </Box>
  );
}
