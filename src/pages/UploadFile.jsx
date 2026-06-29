import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import {
  Box, Typography, Button, Paper, Grid, CircularProgress,
  LinearProgress, Chip, Divider,
} from '@mui/material';
import UploadFileIcon         from '@mui/icons-material/UploadFile';
import CheckCircleIcon        from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon       from '@mui/icons-material/ErrorOutline';
import PlayCircleOutlineIcon  from '@mui/icons-material/PlayCircleOutline';
import WarningAmberIcon       from '@mui/icons-material/WarningAmber';
import PendingOutlinedIcon    from '@mui/icons-material/PendingOutlined';
import { API, apiPost }       from '../api';
import { UNPROCESSED_POLL_MS } from '../hooks/useData';
import { useAppCtx }          from '../context/AppContext';
import { PageHeader, Card, Alert } from '../components/UI';
import { COLOR }              from '../theme';

// ─────────────────────────────────────────────────────────────────────────────
// Filename → ticker parser (mirrors csv_processor.py exactly)
// ─────────────────────────────────────────────────────────────────────────────
const EXCHANGE_PREFIXES = new Set([
  'BINANCE','COINBASE','KRAKEN','BYBIT','OKX','BITMEX',
  'FTX','CME','NASDAQ','NYSE','BITFINEX','HUOBI','KUCOIN','GEMINI','BITSTAMP',
]);
const INTERVAL_SUFFIX = /^\d+(MIN|H|D|W)$/i;
const PURE_NUMBER     = /^\d+$/;
const TICKER_SHAPE    = /^[A-Z]{3,12}$/;

function parseTickerFromFilename(filename, assetNames) {
  // Returns { ticker, error }
  const stem       = filename.replace(/\.csv$/i, '').trim();
  const normalised = stem.replace(/[,_\s]+/g, ' ').trim().toUpperCase();
  const parts      = normalised.split(' ');
  const assetSet   = new Set((assetNames || []).map(a => a.trim().toUpperCase()));

  const candidates = [];
  for (const part of parts) {
    if (EXCHANGE_PREFIXES.has(part))  continue;
    if (INTERVAL_SUFFIX.test(part))   continue;
    if (PURE_NUMBER.test(part))       continue;
    if (TICKER_SHAPE.test(part))      candidates.push(part);
  }

  const matched = candidates.filter(c => assetSet.has(c));

  if (matched.length === 1) return { ticker: matched[0], error: null };
  if (matched.length === 0) return { ticker: null, error: `No matching asset found in "${filename}". Tokens found: ${candidates.join(', ') || 'none'}` };
  return { ticker: null, error: `Multiple assets in "${filename}": ${matched.join(', ')}. Use one asset per file.` };
}

// ─────────────────────────────────────────────────────────────────────────────
// Timeframe detection from first 64KB of CSV
// ─────────────────────────────────────────────────────────────────────────────
const SEC_TO_TF = {
  60:'1min', 300:'5min', 900:'15min', 1800:'30min',
  3600:'1hour', 7200:'2hour', 14400:'4hour', 28800:'8hour',
  43200:'12hour', 86400:'1day', 172800:'2days', 604800:'1week',
  1209600:'2weeks',
};

// Monthly intervals vary between 28–31 days; match by range
function fuzzyMatchTf(diffSec) {
  if (diffSec >= 2419200 && diffSec <= 2764800) return '1month'; // 28–32 days
  return null;
}

function detectTimeframeFromFile(fileObj) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Cannot read file.'));
    reader.onload  = () => {
      try {
        const lines   = String(reader.result || '').split(/\r?\n/).filter(Boolean);
        if (lines.length < 3) throw new Error('Need at least 2 data rows.');
        const header  = lines[0].split(',').map(s => s.trim());
        const timeIdx = header.findIndex(h => h.toLowerCase() === 'time');
        if (timeIdx < 0) throw new Error('Missing "time" column.');

        // Collect up to 20 timestamps and compute diffs
        const times = [];
        for (let i = 1; i < Math.min(lines.length, 22); i++) {
          const val = Number(lines[i].split(',')[timeIdx]);
          if (Number.isFinite(val) && val > 0) times.push(val);
        }
        if (times.length < 2) throw new Error('Not enough valid timestamps.');

        const diffs = [];
        for (let i = 1; i < times.length; i++) {
          const d = Math.abs(times[i] - times[i - 1]);
          if (d > 0) diffs.push(d);
        }

        // Use the most frequent diff (mode) — handles irregular first rows
        const freq = {};
        for (const d of diffs) freq[d] = (freq[d] || 0) + 1;
        const diff = Number(Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0]);

        const tf = SEC_TO_TF[diff] || fuzzyMatchTf(diff);
        if (!tf) throw new Error(`Unsupported interval: ${diff}s.`);
        resolve(tf);
      } catch (e) { reject(e); }
    };
    reader.readAsText(fileObj.slice(0, 64 * 1024));
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Queue item status chip
// ─────────────────────────────────────────────────────────────────────────────
const STATUS_META = {
  pending:    { label: 'Pending',    color: 'default',  Icon: PendingOutlinedIcon },
  validating: { label: 'Validating', color: 'info',     Icon: CircularProgress    },
  uploading:  { label: 'Uploading',  color: 'info',     Icon: CircularProgress    },
  processing: { label: 'Processing', color: 'info',     Icon: CircularProgress    },
  done:       { label: 'Done',       color: 'success',  Icon: CheckCircleIcon     },
  failed:     { label: 'Failed',     color: 'error',    Icon: ErrorOutlineIcon    },
};

function StatusChip({ status }) {
  const { label, color } = STATUS_META[status] || STATUS_META.pending;
  const isSpinner = ['validating','uploading','processing'].includes(status);
  return (
    <Chip
      size="small"
      label={label}
      color={color}
      icon={isSpinner ? <CircularProgress size={12} color="inherit" /> : undefined}
      sx={{ fontSize: 11, fontWeight: 700, height: 22 }}
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────────────────────────
export default function UploadFile() {
  const { assetNames, tfValues } = useAppCtx();

  // queue: array of { id, file, filename, ticker, timeframe, status, error, result }
  const [queue,            setQueue]            = useState([]);
  const [drag,             setDrag]             = useState(false);
  const [unprocessedCount, setUnprocessedCount] = useState(null);
  const [globalProcessing, setGlobalProcessing] = useState(false);

  const fileInputRef  = useRef(null);
  const processingRef = useRef(false); // guard: only one pipeline at a time
  const pollRef       = useRef(null);

  const allowedTfSet = useMemo(
    () => new Set((tfValues || []).map(v => String(v).trim()).filter(Boolean)),
    [tfValues]
  );

  // ── Unprocessed counter ──────────────────────────────────────────────────
  const refreshUnprocessed = useCallback(async () => {
    try {
      const res  = await fetch(API.unprocessed, { cache: 'no-store' });
      const json = await res.json();
      if (json.unprocessed_count != null) setUnprocessedCount(json.unprocessed_count);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { void refreshUnprocessed(); }, [refreshUnprocessed]);

  // ── Queue item updater ───────────────────────────────────────────────────
  const updateItem = useCallback((id, patch) => {
    setQueue(q => q.map(item => item.id === id ? { ...item, ...patch } : item));
  }, []);

  // ── Validate one file (client-side only, no network) ────────────────────
  async function validateFile(file) {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      return { ok: false, error: 'Not a .csv file.' };
    }
    // Detect timeframe
    let timeframe = '';
    try {
      timeframe = await detectTimeframeFromFile(file);
    } catch (e) {
      return { ok: false, error: e.message };
    }
    if (!allowedTfSet.has(timeframe)) {
      return { ok: false, error: `Timeframe "${timeframe}" not in your Timeframes list. Add it under Assets & Timeframes.` };
    }
    // Detect ticker
    const { ticker, error: tickerErr } = parseTickerFromFilename(file.name, assetNames);
    if (tickerErr) {
      return { ok: false, error: tickerErr };
    }
    return { ok: true, ticker, timeframe };
  }

  // ── Add files to queue ───────────────────────────────────────────────────
  async function addFiles(fileList) {
    const files = Array.from(fileList).filter(f => f.name.toLowerCase().endsWith('.csv'));
    if (!files.length) return;

    // Create pending entries first so UI shows them immediately
    const newItems = files.map(f => ({
      id:        `${f.name}-${Date.now()}-${Math.random()}`,
      file:      f,
      filename:  f.name,
      ticker:    '',
      timeframe: '',
      status:    'validating',
      error:     null,
      result:    null,
    }));

    setQueue(q => [...q, ...newItems]);

    // Validate each file client-side
    for (const item of newItems) {
      const v = await validateFile(item.file);
      if (v.ok) {
        updateItem(item.id, { ticker: v.ticker, timeframe: v.timeframe, status: 'pending' });
      } else {
        updateItem(item.id, { status: 'failed', error: v.error });
      }
    }

    // Sort queue: group by ticker (A→Z), then by timeframe seconds ascending
    const TF_SECONDS = {
      '1min':60,'5min':300,'15min':900,'30min':1800,
      '1hour':3600,'2hour':7200,'4hour':14400,'8hour':28800,
      '12hour':43200,'1day':86400,'2days':172800,'1week':604800,
      '2weeks':1209600,'1month':2592000,
    };
    setQueue(q => [...q].sort((a, b) => {
      const ta = a.ticker || '', tb = b.ticker || '';
      if (ta !== tb) return ta.localeCompare(tb);
      return (TF_SECONDS[a.timeframe] || 0) - (TF_SECONDS[b.timeframe] || 0);
    }));

    // Start the pipeline if not already running
    runPipeline();
  }

  // ── Auto pipeline — upload + process each pending item sequentially ──────
  async function runPipeline() {
    if (processingRef.current) return; // already running
    processingRef.current = true;
    setGlobalProcessing(true);

    // Start polling unprocessed count during pipeline
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(refreshUnprocessed, UNPROCESSED_POLL_MS);

    try {
      while (true) {
        // Find the next pending item
        // We read from the DOM state via a callback to get latest queue
        let nextItem = null;
        await new Promise(resolve => {
          setQueue(q => {
            nextItem = q.find(i => i.status === 'pending') || null;
            resolve();
            return q;
          });
        });

        if (!nextItem) break; // no more pending items — done

        const { id, file, ticker, timeframe } = nextItem;

        // ── Step 1: Upload ─────────────────────────────────────────────
        updateItem(id, { status: 'uploading' });
        let uploadResult = null;
        try {
          const fd  = new FormData();
          fd.append('file', file);
          const url = `${API.upload}?ticker=${encodeURIComponent(ticker)}`;
          const res  = await fetch(url, { method: 'POST', body: fd });
          const json = await res.json();
          if (!res.ok) throw new Error(json.message || `HTTP ${res.status}`);
          uploadResult = json;
        } catch (e) {
          updateItem(id, { status: 'failed', error: `Upload failed: ${e.message}` });
          continue; // skip to next file
        }

        // ── Step 2: Process ────────────────────────────────────────────
        updateItem(id, { status: 'processing' });
        await refreshUnprocessed();
        try {
          const rowsInserted = uploadResult?.rows_inserted ?? 0;
          const limit = Math.max(rowsInserted, 1000);
          const r = await apiPost(API.processData, { limit, commit_every: 1 });
          if (r.status === 'success') {
            updateItem(id, {
              status: 'done',
              result: { ...uploadResult, processed: r.processed, errors: r.errors },
            });
          } else {
            updateItem(id, { status: 'failed', error: `Processing failed: ${r.message}` });
          }
        } catch (e) {
          updateItem(id, { status: 'failed', error: `Processing failed: ${e.message}` });
        }

        await refreshUnprocessed();
      }
    } finally {
      processingRef.current = false;
      setGlobalProcessing(false);
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
      await refreshUnprocessed();
    }
  }

  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
  }, []);

  function onDrop(e) {
    e.preventDefault(); setDrag(false);
    void addFiles(e.dataTransfer.files);
  }

  function onFileChange(e) {
    void addFiles(e.target.files);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  // ── Queue summary counts ─────────────────────────────────────────────────
  const counts = useMemo(() => {
    const c = { pending: 0, active: 0, done: 0, failed: 0, total: queue.length };
    for (const item of queue) {
      if (item.status === 'pending')   c.pending++;
      else if (['validating','uploading','processing'].includes(item.status)) c.active++;
      else if (item.status === 'done')   c.done++;
      else if (item.status === 'failed') c.failed++;
    }
    return c;
  }, [queue]);

  const hasQueue = queue.length > 0;

  return (
    <Box sx={{ p: 3, maxWidth: 1100, mx: 'auto' }}>
      <PageHeader
        title="Upload CSV Data"
        sub="Select multiple files — ticker and timeframe auto-detected, files processed automatically in queue"
      />

      {/* ── DROP ZONE ── */}
      <Card title="Select Files">
        <Paper
          variant="outlined"
          onDragOver={e => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          sx={{
            height: 160, display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            gap: 1.5, cursor: 'pointer', border: '2px dashed',
            borderColor: drag ? 'primary.main' : 'divider',
            borderRadius: 2, bgcolor: drag ? 'primary.light' : 'grey.50',
            transition: 'all 0.2s ease',
            '&:hover': { borderColor: 'primary.main', bgcolor: 'primary.light' },
          }}
        >
          <UploadFileIcon sx={{ fontSize: 40, color: drag ? 'primary.main' : 'text.disabled' }} />
          <Box sx={{ textAlign: 'center' }}>
            <Typography fontWeight={600} color="text.secondary" sx={{ fontSize: 13 }}>
              Drag & drop one or more CSV files, or click to browse
            </Typography>
            <Typography variant="caption" color="text.disabled" sx={{ display: 'block', mt: 0.5 }}>
              Ticker auto-detected from filename (e.g. COINBASE_BTCUSD, 1D.csv → BTCUSD)
            </Typography>
            <Typography variant="caption" color="text.disabled">
              Required columns: time, open, high, low, close, Volume, RSI, K, D
            </Typography>
          </Box>
          <input
            ref={fileInputRef} type="file" accept=".csv" multiple
            style={{ display: 'none' }} onChange={onFileChange}
          />
        </Paper>

        {/* Summary bar */}
        {hasQueue && (
          <Box sx={{ display: 'flex', gap: 1.5, mt: 2, flexWrap: 'wrap', alignItems: 'center' }}>
            <Typography variant="caption" color="text.secondary" fontWeight={600}>
              {counts.total} file{counts.total !== 1 ? 's' : ''}:
            </Typography>
            {counts.done    > 0 && <Chip size="small" label={`${counts.done} done`}    color="success" sx={{ fontSize: 11, height: 22 }} />}
            {counts.active  > 0 && <Chip size="small" label={`${counts.active} active`} color="info"    sx={{ fontSize: 11, height: 22 }} icon={<CircularProgress size={12} color="inherit" />} />}
            {counts.pending > 0 && <Chip size="small" label={`${counts.pending} pending`} sx={{ fontSize: 11, height: 22 }} />}
            {counts.failed  > 0 && <Chip size="small" label={`${counts.failed} failed`} color="error"   sx={{ fontSize: 11, height: 22 }} />}
            {unprocessedCount != null && unprocessedCount > 0 && (
              <Chip size="small" label={`${unprocessedCount.toLocaleString()} unprocessed rows`} color="warning" sx={{ fontSize: 11, height: 22 }} />
            )}
            <Box sx={{ flex: 1 }} />
            <Button
              size="small" variant="outlined" color="error"
              onClick={() => setQueue([])}
              disabled={globalProcessing}
              sx={{ fontSize: 11, height: 26 }}
            >
              Clear all
            </Button>
          </Box>
        )}
      </Card>

      {/* ── QUEUE TABLE ── */}
      {hasQueue && (
        <Card title="Queue" subtitle="Files grouped by ticker, sorted by timeframe — processed automatically in order">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
            {(() => {
              // Group by ticker
              const groups = {};
              const order  = [];
              queue.forEach((item, idx) => {
                const key = item.ticker || '(detecting…)';
                if (!groups[key]) { groups[key] = []; order.push(key); }
                groups[key].push({ item, idx });
              });
              return order.map(ticker => (
                <Box key={ticker} sx={{ mb: 1.5 }}>
                  {/* Ticker header */}
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.75, px: 0.5 }}>
                    <Chip label={ticker} color="primary" size="small"
                      sx={{ fontWeight: 800, fontSize: 12, height: 24 }} />
                    <Box sx={{ flex: 1, height: '1px', bgcolor: '#e2e8f0' }} />
                    <Typography variant="caption" color="text.disabled" sx={{ fontSize: 10 }}>
                      {groups[ticker].length} file{groups[ticker].length !== 1 ? 's' : ''}
                    </Typography>
                  </Box>
                  {/* Files in group */}
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, pl: 1.5 }}>
                    {groups[ticker].map(({ item, idx }) => (
              <Paper
                key={item.id}
                variant="outlined"
                sx={{
                  p: 1.5, borderRadius: 2,
                  borderColor: item.status === 'done'   ? '#86efac'
                             : item.status === 'failed' ? '#fca5a5'
                             : item.status === 'processing' || item.status === 'uploading' ? '#93c5fd'
                             : 'divider',
                  bgcolor: item.status === 'done'   ? '#f0fdf4'
                         : item.status === 'failed' ? '#fef2f2'
                         : item.status === 'processing' || item.status === 'uploading' ? '#eff6ff'
                         : 'background.paper',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                  <Typography variant="caption" color="text.disabled" sx={{ fontWeight: 700, minWidth: 20 }}>
                    {idx + 1}
                  </Typography>
                  <Typography sx={{ fontSize: 13, fontWeight: 600, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.filename}
                  </Typography>
                  {item.timeframe && (
                    <Chip size="small" label={item.timeframe} variant="outlined" sx={{ fontSize: 11, height: 22 }} />
                  )}
                  <StatusChip status={item.status} />
                  {item.status === 'done' && item.result && (
                    <Typography variant="caption" color="success.dark" sx={{ fontWeight: 600 }}>
                      {item.result.rows_inserted?.toLocaleString()} rows inserted
                      {item.result.rows_skipped > 0 && ` · ${item.result.rows_skipped?.toLocaleString()} skipped (before start date)`}
                      {item.result.processed != null && ` · ${item.result.processed?.toLocaleString()} processed`}
                    </Typography>
                  )}
                </Box>
                {['uploading', 'processing'].includes(item.status) && (
                  <LinearProgress sx={{ mt: 1, borderRadius: 2, height: 3 }} />
                )}
                {item.status === 'failed' && item.error && (
                  <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.75, pl: 4.5 }}>
                    {item.error}
                  </Typography>
                )}
              </Paper>
                    ))}
                  </Box>
                </Box>
              ));
            })()}
          </Box>
        </Card>
      )}

      {/* ── HOW IT WORKS ── */}
      {!hasQueue && (
        <Card title="How it works" accent="amber">
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
            <WarningAmberIcon sx={{ color: 'warning.main', fontSize: 22, flexShrink: 0, mt: 0.25 }} />
            <Box>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: 13, lineHeight: 1.8 }}>
                <strong style={{ color: '#0f172a' }}>1. Drop any CSV files</strong> — ticker is read from the filename
                (e.g. <code>COINBASE_BTCUSD, 1D.csv</code> → <strong>BTCUSD</strong>), timeframe from the data.<br />
                <strong style={{ color: '#0f172a' }}>2. Files auto-validate</strong> — if ticker or timeframe can't be detected or aren't in your lists, the file is marked failed and skipped automatically.<br />
                <strong style={{ color: '#0f172a' }}>3. Valid files upload and process automatically</strong> — no clicking required. Each file uploads, then indicators are computed immediately before the next file starts.
              </Typography>
            </Box>
          </Box>
        </Card>
      )}
    </Box>
  );
}
