import React, { useMemo, useState } from 'react';
import {
  Box, Typography, Button, Grid, TextField, Select, MenuItem,
  Divider, CircularProgress, Radio, RadioGroup, FormControlLabel,
} from '@mui/material';
import DeleteOutlineIcon  from '@mui/icons-material/DeleteOutline';
import { API, apiPost }  from '../api';
import { useAppCtx }     from '../context/AppContext';
import { PageHeader, Card, Alert } from '../components/UI';

const toLocalDateTime = (dateStr, endOfDay = false) => {
  if (!dateStr) return null;
  return `${dateStr}${endOfDay ? 'T23:59:59' : 'T00:00:00'}`;
};

const selectSx = { fontSize: 13, height: 38 };

export default function DeleteData() {
  const { assetNames, tfValues, fromDate: globalFrom, toDate: globalTo } = useAppCtx();

  // ── Section 1: Unprocessed raw rows ──────────────────────────────────────
  const [loadingUnprocessed, setLoadingUnprocessed] = useState(false);
  const [unprocessedRes,     setUnprocessedRes]     = useState(null);

  // ── Section 2: Processed raw rows ────────────────────────────────────────
  const [loadingRaw, setLoadingRaw] = useState(false);
  const [rawRes,     setRawRes]     = useState(null);

  // ── Section 3: Indicators ─────────────────────────────────────────────────
  const [asset,              setAsset]              = useState('');
  const [timeframe,          setTimeframe]          = useState('');
  const [scope,              setScope]              = useState('all');
  const [rangeFrom,          setRangeFrom]          = useState(globalFrom || '');
  const [rangeTo,            setRangeTo]            = useState(globalTo   || '');
  const [loadingIndicators,  setLoadingIndicators]  = useState(false);
  const [indRes,             setIndRes]             = useState(null);

  // ── Shared error ──────────────────────────────────────────────────────────
  const [error, setError] = useState('');

  const safeAssets = useMemo(() => (assetNames || []).map(n => String(n).trim()).filter(Boolean), [assetNames]);
  const safeTFs    = useMemo(() => (tfValues   || []).map(v => String(v).trim()).filter(Boolean), [tfValues]);

  React.useEffect(() => {
    if (!safeAssets.length) return;
    if (!asset) setAsset(safeAssets.includes('ETHUSD') ? 'ETHUSD' : safeAssets[0]);
  }, [safeAssets, asset]);

  React.useEffect(() => {
    if (!safeTFs.length) return;
    if (!timeframe) setTimeframe(safeTFs.includes('4hour') ? '4hour' : safeTFs[0]);
  }, [safeTFs, timeframe]);

  const canDeleteIndicators = asset && timeframe &&
    (scope === 'all' || (rangeFrom && rangeTo && rangeFrom <= rangeTo));

  // ── Handlers ──────────────────────────────────────────────────────────────

  async function handleDeleteUnprocessed() {
    if (!window.confirm(
      'Delete ALL unprocessed rows from TradingViewRawData?\n\n' +
      'These are rows that have been uploaded but not yet had indicators computed. ' +
      'This cannot be undone.'
    )) return;
    setError(''); setUnprocessedRes(null); setLoadingUnprocessed(true);
    try {
      const r = await apiPost(API.deleteUnprocessedRaw, {});
      if (r?.status === 'success') setUnprocessedRes(r);
      else setError(r?.message || 'Delete failed');
    } catch (e) { setError(e.message); }
    finally { setLoadingUnprocessed(false); }
  }

  async function handleDeleteRaw() {
    if (!window.confirm(
      'Delete ALL processed rows from TradingViewRawData?\n\n' +
      'These are raw webhook/CSV rows that have already had indicators computed. ' +
      'This cannot be undone.'
    )) return;
    setError(''); setRawRes(null); setLoadingRaw(true);
    try {
      const r = await apiPost(API.deleteRaw, {});
      if (r?.status === 'success') setRawRes(r);
      else setError(r?.message || 'Delete failed');
    } catch (e) { setError(e.message); }
    finally { setLoadingRaw(false); }
  }

  async function handleDeleteIndicators() {
    if (!canDeleteIndicators) {
      setError('Select ticker, timeframe, and a valid date range.');
      return;
    }
    const msg = scope === 'all'
      ? `Delete ALL indicators for ${asset} @ ${timeframe}? This cannot be undone.`
      : `Delete indicators for ${asset} @ ${timeframe} between ${rangeFrom} and ${rangeTo}? This cannot be undone.`;
    if (!window.confirm(msg)) return;
    setError(''); setIndRes(null); setLoadingIndicators(true);
    try {
      const payload = { ticker: asset, chart_interval: timeframe, scope };
      if (scope === 'range') {
        payload.from_datetime = toLocalDateTime(rangeFrom, false);
        payload.to_datetime   = toLocalDateTime(rangeTo,   true);
      }
      const r = await apiPost(API.deleteIndicators, payload);
      if (r?.status === 'success') setIndRes(r);
      else setError(r?.message || 'Delete failed');
    } catch (e) { setError(e.message); }
    finally { setLoadingIndicators(false); }
  }

  return (
    <Box sx={{ p: 3 }}>
      <PageHeader
        title="Delete Data"
        sub="Maintenance tools — all actions require confirmation and cannot be undone"
      />

      {/* ── 1. Delete unprocessed raw rows ── */}
      <Card title="Delete unprocessed raw rows" accent="amber">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, lineHeight: 1.7 }}>
          Removes all rows where <code>is_processed = false</code> from <strong>TradingViewRawData</strong>.
          Use this to clear uploaded CSV rows that failed processing or are no longer needed.
        </Typography>
        <Button
          variant="contained" color="error"
          disabled={loadingUnprocessed}
          onClick={() => void handleDeleteUnprocessed()}
          startIcon={loadingUnprocessed ? <CircularProgress size={16} color="inherit" /> : <DeleteOutlineIcon />}
          sx={{ height: 40 }}
        >
          {loadingUnprocessed ? 'Deleting…' : 'Delete unprocessed raw rows'}
        </Button>
        {unprocessedRes && (
          <Box sx={{ mt: 2 }}>
            <Alert type="success" style={{ marginBottom: 0 }}>
              Deleted <strong>{unprocessedRes.deleted ?? 0}</strong> unprocessed raw rows.
            </Alert>
          </Box>
        )}
      </Card>

      {/* ── 2. Delete processed raw rows ── */}
      <Card title="Delete processed raw rows" accent="amber">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, lineHeight: 1.7 }}>
          Removes all rows where <code>is_processed = true</code> from <strong>TradingViewRawData</strong>.
          Safe to run after indicators have been computed — these rows are no longer needed.
        </Typography>
        <Button
          variant="contained" color="error"
          disabled={loadingRaw}
          onClick={() => void handleDeleteRaw()}
          startIcon={loadingRaw ? <CircularProgress size={16} color="inherit" /> : <DeleteOutlineIcon />}
          sx={{ height: 40 }}
        >
          {loadingRaw ? 'Deleting…' : 'Delete processed raw rows'}
        </Button>
        {rawRes && (
          <Box sx={{ mt: 2 }}>
            <Alert type="success" style={{ marginBottom: 0 }}>
              Deleted <strong>{rawRes.deleted ?? 0}</strong> processed raw rows.
            </Alert>
          </Box>
        )}
      </Card>

      {/* ── 3. Delete indicators ── */}
      <Card title="Delete indicators (TechnicalIndicatorsData)" accent="amber">
        <Grid container spacing={2} alignItems="flex-end" sx={{ mb: 1.5 }}>
          <Grid item xs={12} sm={4}>
            <Typography variant="caption" fontWeight={700} sx={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em', color: 'text.secondary', display: 'block', mb: 0.75 }}>
              Asset
            </Typography>
            <Select fullWidth size="small" value={asset} onChange={e => setAsset(e.target.value)} sx={selectSx}>
              {safeAssets.map(n => <MenuItem key={n} value={n} sx={{ fontSize: 13 }}>{n}</MenuItem>)}
            </Select>
          </Grid>
          <Grid item xs={12} sm={4}>
            <Typography variant="caption" fontWeight={700} sx={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em', color: 'text.secondary', display: 'block', mb: 0.75 }}>
              Timeframe
            </Typography>
            <Select fullWidth size="small" value={timeframe} onChange={e => setTimeframe(e.target.value)} sx={selectSx}>
              {safeTFs.map(v => <MenuItem key={v} value={v} sx={{ fontSize: 13 }}>{v}</MenuItem>)}
            </Select>
          </Grid>
          <Grid item xs={12} sm={4}>
            <Typography variant="caption" fontWeight={700} sx={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em', color: 'text.secondary', display: 'block', mb: 0.75 }}>
              Scope
            </Typography>
            <RadioGroup row value={scope} onChange={(_, v) => setScope(v)}>
              <FormControlLabel value="all"   control={<Radio size="small" />} label="All" />
              <FormControlLabel value="range" control={<Radio size="small" />} label="Date range" />
            </RadioGroup>
          </Grid>
        </Grid>

        {scope === 'range' && (
          <Grid container spacing={2} sx={{ mb: 1.5 }}>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth type="date" size="small" label="From"
                value={rangeFrom} onChange={e => setRangeFrom(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth type="date" size="small" label="To"
                inputProps={{ min: rangeFrom || undefined }}
                value={rangeTo} onChange={e => setRangeTo(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
          </Grid>
        )}

        <Divider sx={{ mb: 1.5 }} />

        <Button
          variant="contained" color="error"
          disabled={!canDeleteIndicators || loadingIndicators}
          onClick={() => void handleDeleteIndicators()}
          startIcon={loadingIndicators ? <CircularProgress size={16} color="inherit" /> : <DeleteOutlineIcon />}
          sx={{ height: 40 }}
        >
          {loadingIndicators
            ? 'Deleting…'
            : scope === 'all'
              ? `Delete all indicators — ${asset} ${timeframe}`
              : 'Delete indicators (date range)'}
        </Button>

        {indRes && (
          <Box sx={{ mt: 2 }}>
            <Alert type="success" style={{ marginBottom: 0 }}>
              Deleted <strong>{indRes.deleted ?? 0}</strong> indicator rows
              for <strong>{asset}</strong> @ <strong>{timeframe}</strong>
              {scope === 'range' && <> between <strong>{rangeFrom}</strong> and <strong>{rangeTo}</strong></>}.
            </Alert>
          </Box>
        )}
      </Card>

      {error && (
        <Box sx={{ mt: 2 }}>
          <Alert type="error" style={{ marginBottom: 0 }}>{error}</Alert>
        </Box>
      )}
    </Box>
  );
}
