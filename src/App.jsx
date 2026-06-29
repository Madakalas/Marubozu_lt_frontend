import React, { useState, useEffect } from 'react';
import {
  Box, AppBar, Toolbar, Drawer, List, ListItemButton, ListItemIcon,
  ListItemText, Divider, Typography, IconButton, Chip, useTheme, alpha,
  Tooltip, Badge,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import FiberManualRecordIcon from '@mui/icons-material/FiberManualRecord';

import { AppProvider } from './context/AppContext';
import { useUnprocessed, UNPROCESSED_POLL_MS } from './hooks/useData';

import Dashboard          from './pages/Dashboard';
import DataViewer         from './pages/DataViewer';
import UploadFile         from './pages/UploadFile';
import ManageAssets       from './pages/ManageAssets';
import DeleteData        from './pages/DeleteData';
import Backtest           from './pages/Backtest';
import BacktestResults    from './pages/BacktestResults';
import BacktestAnalysis   from './pages/BacktestAnalysis';
import { GapAnalysis, RecomputeTechnicals, UnprocessedMonitor, CsvSettings } from './pages/Utilities';
import { SignalEDA, MTFBacktestAnalysis } from './pages/AdvancedPages';
import DataAnalysis from './pages/DataAnalysis';
import MonthlyHeatmap from './pages/MonthlyHeatmap';

const DRAWER_WIDTH = 252;

// Custom SVG nav icons (unchanged from original)
function NavIcon({ k }) {
  const props = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };
  switch (k) {
    case 'data_viewer':
      return <svg viewBox="0 0 24 24" {...props}><path d="M4 19V5"/><path d="M4 19h16"/><path d="M7 15l3-4 3 2 4-6"/></svg>;
    case 'upload_file':
      return <svg viewBox="0 0 24 24" {...props}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5-5 5 5"/><path d="M12 5v14"/></svg>;
    case 'gap_analysis':
      return <svg viewBox="0 0 24 24" {...props}><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/><path d="M8 12h6"/></svg>;
    case 'recompute_technicals':
      return <svg viewBox="0 0 24 24" {...props}><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>;
    case 'csv_settings':
      return <svg viewBox="0 0 24 24" {...props}><circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M4.93 4.93a10 10 0 0 0 0 14.14"/></svg>;
    case 'backtest':
      return <svg viewBox="0 0 24 24" {...props}><path d="M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7z"/></svg>;
    case 'backtest_results':
      return <svg viewBox="0 0 24 24" {...props}><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/></svg>;
    case 'backtest_analysis':
      return <svg viewBox="0 0 24 24" {...props}><path d="M4 19V5"/><path d="M4 19h17"/><path d="M7 14l3-3 3 2 4-6"/><path d="M7 14v4"/></svg>;
    case 'mtf_backtest_analysis':
      return <svg viewBox="0 0 24 24" {...props}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M3 12h3"/></svg>;
    case 'signal_eda':
      return <svg viewBox="0 0 24 24" {...props}><circle cx="11" cy="11" r="7"/><path d="M21 21l-3.4-3.4"/><path d="M9 13l3-6 3 6"/></svg>;
    case 'monthly_heatmap':
      return <svg viewBox="0 0 24 24" {...props}><rect x="3" y="4" width="4" height="4" rx="1"/><rect x="10" y="4" width="4" height="4" rx="1"/><rect x="17" y="4" width="4" height="4" rx="1"/><rect x="3" y="11" width="4" height="4" rx="1"/><rect x="10" y="11" width="4" height="4" rx="1"/><rect x="17" y="11" width="4" height="4" rx="1"/><rect x="3" y="18" width="4" height="4" rx="1"/><rect x="10" y="18" width="4" height="4" rx="1"/><rect x="17" y="18" width="4" height="4" rx="1"/></svg>;
    case 'prediction_lab':
      return <svg viewBox="0 0 24 24" {...props}><path d="M9 3H5a2 2 0 0 0-2 2v4"/><path d="M9 3h6"/><path d="M15 3h4a2 2 0 0 1 2 2v4"/><path d="M3 9v6"/><path d="M21 9v6"/><path d="M3 15v4a2 2 0 0 0 2 2h4"/><path d="M21 15v4a2 2 0 0 1-2 2h-4"/><path d="M9 21h6"/><path d="m9 9 3 3 3-3"/><path d="m9 15 3-3 3 3"/></svg>;
    case 'model_training':
      return <svg viewBox="0 0 24 24" {...props}><circle cx="12" cy="12" r="3"/><path d="M3 12h3m12 0h3M12 3v3m0 12v3m-6.4-2.6 2.1-2.1m8.6-8.6 2.1-2.1M4.6 4.6l2.1 2.1m8.6 8.6 2.1 2.1"/></svg>;
    case 'forecast_viewer':
      return <svg viewBox="0 0 24 24" {...props}><polyline points="2 12 7 3 12 9 16 5 22 12"/><path d="M2 20h20"/></svg>;
    case 'live_trading':
      return <svg viewBox="0 0 24 24" {...props}><circle cx="12" cy="12" r="9"/><path d="M12 8v4l2 2"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>;
    case 'portfolio':
      return <svg viewBox="0 0 24 24" {...props}><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line x1="12" y1="12" x2="12" y2="16"/><line x1="10" y1="14" x2="14" y2="14"/></svg>;
    case 'trade_history':
      return <svg viewBox="0 0 24 24" {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>;
    case 'unprocessed_monitor':
      return <svg viewBox="0 0 24 24" {...props}><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>;
    case 'manage_assets':
      return <svg viewBox="0 0 24 24" {...props}><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 7v10"/></svg>;
    case 'delete_data':
      return <svg viewBox="0 0 24 24" {...props}><path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 7l1-2h10l1 2"/><path d="M7 7l1 14h8l1-14"/></svg>;
    case 'data_analysis':
      return <svg viewBox="0 0 24 24" {...props}><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>;
    default:
      return <svg viewBox="0 0 24 24" {...props}><path d="M12 2v20"/><path d="M2 12h20"/></svg>;
  }
}

const NAV = [
  { group: 'Data management', items: [
    { key: 'data_viewer',          label: 'Data Viewer' },
    { key: 'upload_file',          label: 'Upload CSV' },
    { key: 'delete_data',         label: 'Delete Data' },
    { key: 'gap_analysis',         label: 'Gap Analysis' },
    { key: 'data_analysis',        label: 'Data Analysis' },
    { key: 'recompute_technicals', label: 'Recompute Technicals' },
    { key: 'csv_settings',         label: 'CSV Settings' },
  ]},
  { group: 'Strategy & backtesting', items: [
    { key: 'backtest',              label: 'Run Backtest' },
    { key: 'backtest_results',      label: 'Results Viewer' },
    { key: 'backtest_analysis',     label: 'Chart Analysis' },
    { key: 'mtf_backtest_analysis', label: 'MTF Analysis' },
    { key: 'signal_eda',            label: 'Signal EDA' },
    { key: 'monthly_heatmap',       label: 'Monthly Heatmap' },
  ]},
  { group: 'Prediction', items: [
    { key: 'prediction_lab',  label: 'Prediction Lab'  },
    { key: 'model_training',  label: 'Model Training'  },
    { key: 'forecast_viewer', label: 'Forecast Viewer' },
  ]},
  { group: 'Trading', items: [
    { key: 'live_trading',  label: 'Live Trading'  },
    { key: 'portfolio',     label: 'Portfolio'     },
    { key: 'trade_history', label: 'Trade History' },
  ]},
  { group: 'System', items: [
    { key: 'unprocessed_monitor', label: 'System Monitor' },
    { key: 'manage_assets',       label: 'Assets & Timeframes' },
  ]},
];

const ALL_PAGE_KEYS = [
  'dashboard', 'data_viewer', 'upload_file', 'gap_analysis', 'data_analysis', 'recompute_technicals',
  'csv_settings', 'manage_assets', 'delete_data', 'backtest', 'backtest_results', 'backtest_analysis',
  'mtf_backtest_analysis', 'signal_eda', 'monthly_heatmap', 'unprocessed_monitor',
  'prediction_lab', 'model_training', 'forecast_viewer',
  'live_trading', 'portfolio', 'trade_history',
];

function ComingSoon({ title, icon, desc }) {
  return (
    <Box sx={{ p: 4, maxWidth: 600 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
        <Typography sx={{ fontSize: 40, lineHeight: 1 }}>{icon}</Typography>
        <Box>
          <Typography variant="h5" fontWeight={700} sx={{ fontSize: 22, color: '#0f172a' }}>{title}</Typography>
          <Typography variant="caption" sx={{ fontSize: 12, color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.08em' }}>Coming Soon</Typography>
        </Box>
      </Box>
      <Typography sx={{ fontSize: 14, color: '#475569', lineHeight: 1.8, mb: 3 }}>{desc}</Typography>
      <Box sx={{ p: 2, bgcolor: '#f8fafc', borderRadius: 2, border: '1px dashed #e2e8f0', display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Typography sx={{ fontSize: 18 }}>🚧</Typography>
        <Typography sx={{ fontSize: 13, color: '#64748b' }}>This section is under development. The data infrastructure is ready — functionality will be added here.</Typography>
      </Box>
    </Box>
  );
}

function AppShell() {
  const [page,       setPage]       = useState('dashboard');
  const [collapsed,  setCollapsed]  = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { count } = useUnprocessed();
  const theme = useTheme();

  useEffect(() => {
    const h = e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'b') { e.preventDefault(); setCollapsed(c => !c); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'h') { e.preventDefault(); setPage('dashboard'); }
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const go = key => { setPage(key); setMobileOpen(false); };

  const unprocessedSeverity = count == null ? 'default'
    : count <= 10  ? 'success'
    : count <= 100 ? 'warning'
    : 'error';

  const pageComponents = {
    dashboard:             <Dashboard navigate={go} count={count} />,
    data_viewer:           <DataViewer isActive={page === 'data_viewer'} />,
    upload_file:           <UploadFile />,
    delete_data:          <DeleteData />,
    gap_analysis:          <GapAnalysis   isActive={page === 'gap_analysis'} />,
    data_analysis:         <DataAnalysis  isActive={page === 'data_analysis'} />,
    recompute_technicals:  <RecomputeTechnicals />,
    csv_settings:          <CsvSettings />,
    manage_assets:         <ManageAssets />,
    backtest:              <Backtest isActive={page === 'backtest'} />,
    backtest_results:      <BacktestResults isActive={page === 'backtest_results'} />,
    backtest_analysis:     <BacktestAnalysis isActive={page === 'backtest_analysis'} />,
    mtf_backtest_analysis: <MTFBacktestAnalysis isActive={page === 'mtf_backtest_analysis'} />,
    signal_eda:            <SignalEDA isActive={page === 'signal_eda'} />,
    monthly_heatmap:       <MonthlyHeatmap isActive={page === 'monthly_heatmap'} />,
    prediction_lab:        <ComingSoon title="Prediction Lab"   icon="🔮" desc="ML-powered price prediction — run inference on historical patterns to forecast future candle direction and magnitude." />,
    model_training:        <ComingSoon title="Model Training"   icon="🧠" desc="Train, evaluate and version machine learning models on your indicator data. Configure features, train/test splits and hyperparameters." />,
    forecast_viewer:       <ComingSoon title="Forecast Viewer"  icon="📈" desc="Visualise model forecasts alongside real price data. Compare predicted vs actual across multiple timeframes." />,
    live_trading:          <ComingSoon title="Live Trading"     icon="⚡" desc="Connect to exchange APIs and execute trades based on live signals. Configure position sizing, risk limits and order types." />,
    portfolio:             <ComingSoon title="Portfolio"        icon="💼" desc="Track open positions, P&L, exposure and margin across all connected exchanges and strategies." />,
    trade_history:         <ComingSoon title="Trade History"    icon="📋" desc="Full audit log of all executed trades with entry/exit prices, fees, P&L and matched signals." />,
    unprocessed_monitor:   <UnprocessedMonitor />,
  };

  const navItemSx = (active) => ({
    borderRadius: 1.5,
    minHeight: 36,
    px: 1.5,
    py: 0.5,
    mb: 0.25,
    color: active ? 'primary.main' : 'text.secondary',
    backgroundColor: active ? alpha(theme.palette.primary.main, 0.08) : 'transparent',
    '&:hover': {
      backgroundColor: active
        ? alpha(theme.palette.primary.main, 0.12)
        : alpha(theme.palette.text.primary, 0.04),
    },
    transition: 'background-color 0.15s',
  });

  const DrawerContent = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <Toolbar sx={{ minHeight: '60px !important' }} />

      <Box sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', py: 1 }}>
        {/* Dashboard */}
        <List dense sx={{ px: 1, pb: 0 }}>
          <ListItemButton
            selected={page === 'dashboard'}
            onClick={() => go('dashboard')}
            sx={navItemSx(page === 'dashboard')}
          >
            <ListItemIcon sx={{ minWidth: 32, color: 'inherit' }}>
              <Box sx={{ width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <HomeOutlinedIcon sx={{ fontSize: 18 }} />
              </Box>
            </ListItemIcon>
            <ListItemText
              primary="Dashboard"
              primaryTypographyProps={{
                fontSize: 13,
                fontWeight: page === 'dashboard' ? 600 : 400,
                color: 'inherit',
              }}
            />
          </ListItemButton>
        </List>

        <Divider sx={{ my: 1 }} />

        {NAV.map((sec, si) => (
          <Box key={sec.group} sx={{ mb: 0.5 }}>
            <Typography
              variant="caption"
              sx={{
                px: 2.5,
                py: 0.5,
                display: 'block',
                fontWeight: 700,
                fontSize: '0.6rem',
                letterSpacing: '.1em',
                textTransform: 'uppercase',
                color: 'text.disabled',
                userSelect: 'none',
              }}
            >
              {sec.group}
            </Typography>
            <List dense sx={{ px: 1, py: 0 }}>
              {sec.items.map(item => (
                <ListItemButton
                  key={item.key}
                  selected={page === item.key}
                  onClick={() => go(item.key)}
                  sx={navItemSx(page === item.key)}
                >
                  <ListItemIcon sx={{ minWidth: 32, color: 'inherit' }}>
                    <Box sx={{ width: 16, height: 16, display: 'flex', alignItems: 'center' }}>
                      <NavIcon k={item.key} />
                    </Box>
                  </ListItemIcon>
                  <ListItemText
                    primary={item.label}
                    primaryTypographyProps={{
                      fontSize: 13,
                      fontWeight: page === item.key ? 600 : 400,
                      color: 'inherit',
                    }}
                  />
                </ListItemButton>
              ))}
            </List>
            {si < NAV.length - 1 && <Divider sx={{ my: 1 }} />}
          </Box>
        ))}
      </Box>

      <Box sx={{
        px: 2, py: 1.5,
        borderTop: '1px solid',
        borderColor: 'divider',
        background: theme.palette.grey[50],
      }}>
        <Typography variant="caption" color="text.disabled" display="block" sx={{ fontWeight: 600 }}>
          Marubozu Capital v4.0
        </Typography>
        <Typography variant="caption" color="text.disabled" sx={{ opacity: 0.7, fontSize: 10 }}>
          Ctrl+B sidebar · Ctrl+H home
        </Typography>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      {/* ── APPBAR ── */}
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          zIndex: theme.zIndex.drawer + 1,
          bgcolor: 'background.paper',
          borderBottom: '1px solid',
          borderColor: 'divider',
          color: 'text.primary',
          boxShadow: '0 1px 3px rgba(0,0,0,.06)',
        }}
      >
        <Toolbar sx={{ minHeight: '60px !important', px: { xs: 1.5, sm: 2 }, gap: 1 }}>
          {/* Sidebar toggle */}
          <Tooltip title="Toggle sidebar (Ctrl+B)">
            <IconButton
              size="small"
              onClick={() => setCollapsed(c => !c)}
              sx={{
                mr: 0.5,
                color: 'text.secondary',
                border: '1px solid',
                borderColor: 'divider',
                width: 32, height: 32,
              }}
            >
              <MenuIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>

          {/* Brand logo */}
          <Box sx={{
            width: 34, height: 34, flexShrink: 0, borderRadius: 1.5,
            background: 'linear-gradient(135deg, #4f7ef8, #6366f1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontWeight: 800, color: '#fff', fontSize: 16, letterSpacing: '-0.5px',
            fontFamily: "'Syne', sans-serif",
            boxShadow: '0 2px 8px rgba(79,126,248,.40)',
            userSelect: 'none',
          }}>
            M
          </Box>

          {/* Brand name */}
          <Box sx={{ mr: 'auto', ml: 1.5, lineHeight: 1 }}>
            <Typography
              variant="subtitle1"
              fontWeight={700}
              onClick={() => go('dashboard')}
              sx={{
                cursor: 'pointer',
                lineHeight: 1.2,
                fontFamily: "'Syne', sans-serif",
                letterSpacing: '-0.3px',
                fontSize: 16,
                color: 'text.primary',
                '&:hover': { color: 'primary.main' },
                transition: 'color 0.15s',
              }}
            >
              Marubozu Capital
            </Typography>
            <Typography variant="caption" color="text.disabled" sx={{ lineHeight: 1, fontSize: 10 }}>
              Algorithmic trading signals · v4.0
            </Typography>
          </Box>

          {/* System online chip */}
          <Chip
            icon={<FiberManualRecordIcon sx={{ fontSize: '8px !important', color: '#22c55e !important', animation: 'blink 2.5s infinite' }} />}
            label="System online"
            size="small"
            variant="outlined"
            sx={{
              fontSize: 11, height: 26,
              borderColor: '#86efac',
              color: '#15803d',
              bgcolor: '#f0fdf4',
              display: { xs: 'none', sm: 'flex' },
            }}
          />

          {/* Unprocessed rows (same cadence as Upload CSV live counter) */}
          <Tooltip
            title={
              <Box sx={{ py: 0.25 }}>
                <Typography variant="caption" display="block" fontWeight={700}>
                  Unprocessed raw rows (all assets)
                </Typography>
                <Typography variant="caption" display="block" sx={{ opacity: 0.9, mt: 0.5 }}>
                  Refreshes every {UNPROCESSED_POLL_MS / 1000}s — matches the live count on Upload CSV while processing.
                </Typography>
              </Box>
            }
            arrow
            enterDelay={400}
          >
            <Chip
              label={
                count == null
                  ? 'Unprocessed: …'
                  : `Unprocessed: ${count.toLocaleString()}`
              }
              size="small"
              color={unprocessedSeverity === 'default' ? undefined : unprocessedSeverity}
              variant={count != null && count > 10 ? 'filled' : 'outlined'}
              sx={{
                fontSize: 11,
                height: 26,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                maxWidth: { xs: 140, sm: 'none' },
                ...(count == null || count <= 10) && {
                  borderColor: 'divider',
                  color: 'text.secondary',
                  bgcolor: 'background.paper',
                },
              }}
            />
          </Tooltip>

          {/* Home button */}
          <Tooltip title="Dashboard (Ctrl+H)">
            <IconButton
              size="small"
              onClick={() => go('dashboard')}
              sx={{
                color: 'text.secondary',
                border: '1px solid',
                borderColor: 'divider',
                width: 32, height: 32,
              }}
            >
              <HomeOutlinedIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>

          {/* Mobile menu button */}
          <IconButton
            size="small"
            onClick={() => setMobileOpen(o => !o)}
            sx={{
              display: { md: 'none' },
              color: 'text.secondary',
              border: '1px solid',
              borderColor: 'divider',
              width: 32, height: 32,
              ml: 0.5,
            }}
          >
            <MenuIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Toolbar>
      </AppBar>

      {/* ── SIDEBAR (Desktop permanent, collapsible) ── */}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', md: 'block' },
          width: collapsed ? 0 : DRAWER_WIDTH,
          flexShrink: 0,
          transition: theme.transitions.create('width', {
            easing: theme.transitions.easing.sharp,
            duration: 220,
          }),
          '& .MuiDrawer-paper': {
            width: DRAWER_WIDTH,
            boxSizing: 'border-box',
            borderRight: '1px solid',
            borderColor: 'divider',
            overflowX: 'hidden',
            transition: theme.transitions.create('transform', {
              easing: theme.transitions.easing.sharp,
              duration: 220,
            }),
            transform: collapsed ? `translateX(-${DRAWER_WIDTH}px)` : 'translateX(0)',
          },
        }}
      >
        {DrawerContent}
      </Drawer>

      {/* ── SIDEBAR (Mobile temporary) ── */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box' },
        }}
      >
        {DrawerContent}
      </Drawer>

      {/* ── MAIN CONTENT ── */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          height: '100vh',
          overflow: 'hidden',
          bgcolor: 'background.default',
          transition: theme.transitions.create('margin-left', {
            easing: theme.transitions.easing.sharp,
            duration: 220,
          }),
        }}
      >
        <Toolbar sx={{ minHeight: '60px !important', flexShrink: 0 }} />
        <Box sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
          {ALL_PAGE_KEYS.map(k => (
            <Box
              key={k}
              sx={{
                display: page === k ? 'block' : 'none',
                minHeight: page === k ? 'auto' : 0,
              }}
            >
              {pageComponents[k]}
            </Box>
          ))}
        </Box>
      </Box>

      <style>{`
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:.35} }
      `}</style>
    </Box>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
