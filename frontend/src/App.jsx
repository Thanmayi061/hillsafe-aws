import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CloudFog, AlertTriangle, CheckCircle2, ThumbsUp, Clock, Mountain,
  Eye, ShieldAlert, Sparkles, PlusCircle, Zap, X, RefreshCw, MapPin,
} from 'lucide-react';
import { INITIAL_ROUTES } from './data/mockRoutes';
import { useGpsLocation } from './useGpsLocation';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const REPORT_COOLDOWN_MS = 15000;
const GPS_ROUTE_ID = 'gps-live';

const HAZARD_TYPES = [
  { label: 'Dense Fog', vis: 25, tone: 'bg-sky-500/15 text-sky-200 border-sky-400/40' },
  { label: 'Black Ice', vis: 80, tone: 'bg-indigo-500/15 text-indigo-200 border-indigo-400/40' },
  { label: 'Hairpin Block', vis: 100, tone: 'bg-amber-500/15 text-amber-200 border-amber-400/40' },
  { label: 'Clear Road', vis: 2000, tone: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40' },
];

function toCellId(lat, lng) {
  return `${(Math.floor(lat * 20) / 20).toFixed(2)}_${(Math.floor(lng * 20) / 20).toFixed(2)}`;
}

function computeSegmentRisk(seg) {
  const weather = seg.weather || {};
  const spread = Math.abs((weather.temperature_2m ?? 18) - (weather.dew_point_2m ?? 12));
  let score = spread <= 1.5 ? 35 : spread <= 3.0 ? 18 : 5;
  const upvotes = (seg.active_reports || []).reduce((sum, r) => sum + (r.upvotes || 1), 0);
  if (upvotes === 1) score += 20;
  else if (upvotes === 2) score += 40;
  else if (upvotes >= 3) score += 60;
  score = Math.min(100, score);
  const status = score >= 65 ? 'RED' : score >= 35 ? 'AMBER' : 'GREEN';
  return { ...seg, risk_score: score, status };
}

function summarizeRoute(segments) {
  const processed = segments.map(computeSegmentRisk);
  const maxScore = processed.reduce((m, s) => Math.max(m, s.risk_score), 0);
  const advisor =
    maxScore >= 65
      ? 'Hold departure for 60–90 mins. Multiple fog/hazard reports confirmed with high humidity.'
      : maxScore >= 35
      ? 'Proceed with caution. Low visibility developing on higher hairpin bends.'
      : 'Safe to depart now. Normal visibility expected along this corridor.';
  return { segments: processed, overall_risk_score: maxScore, advisor_message: advisor };
}

async function fetchOpenMeteoWeather(lat, lng) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lng)}` +
    `&current=temperature_2m,relative_humidity_2m,dew_point_2m,visibility`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const data = await res.json();
  const c = data.current || {};
  return {
    temperature_2m: c.temperature_2m ?? 16,
    relative_humidity_2m: c.relative_humidity_2m ?? 80,
    dew_point_2m: c.dew_point_2m ?? 13,
    visibility: c.visibility ?? 1000,
  };
}

async function reverseGeocodeArea(lat, lng) {
  try {
    const url =
      `https://api.bigdatacloud.net/data/reverse-geocode-client` +
      `?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Geocode failed');
    const data = await res.json();
    const parts = [data.locality || data.city, data.principalSubdivision, data.countryCode].filter(Boolean);
    return parts.length ? parts.join(', ') : `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
  } catch {
    return `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
  }
}

export default function App() {
  const [routes, setRoutes] = useState(INITIAL_ROUTES);
  const [selectedRouteId, setSelectedRouteId] = useState('skota-araku');
  const [gpsRoute, setGpsRoute] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportSegmentId, setReportSegmentId] = useState('seg-1');
  const [selectedHazard, setSelectedHazard] = useState('Dense Fog');
  const [confirmedIds, setConfirmedIds] = useState(() => new Set());
  const [lastSubmitAt, setLastSubmitAt] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState(null);

  const { coords, locLoading, locError, requestLocation } = useGpsLocation();
  const demoEnabled = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('demo') === '1';
  }, []);

  const isGpsMode = selectedRouteId === GPS_ROUTE_ID && Boolean(gpsRoute);
  const activeRoute = isGpsMode ? gpsRoute : routes[selectedRouteId] || Object.values(routes)[0];

  const notify = useCallback((text, kind = 'info') => setToast({ text, kind }), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => { if (locError) notify(locError, 'warn'); }, [locError, notify]);

  const loadGpsCorridor = useCallback(async ({ lat, lng }) => {
    setIsSyncing(true);
    const cellId = toCellId(lat, lng);
    const areaName = await reverseGeocodeArea(lat, lng);
    try {
      if (API_BASE) {
        const res = await fetch(`${API_BASE}/local-status?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const now = Math.floor(Date.now() / 1000);
        const normalizedReports = (data.active_reports || []).map((r) => ({
          ...r,
          expires_in_mins: r.expires_in_mins ?? Math.max(1, Math.round(((r.expires_at || now + 5400) - now) / 60)),
        }));
        setGpsRoute({
          route_id: GPS_ROUTE_ID,
          name: `GPS · ${areaName}`,
          distance_km: 5,
          cell_id: cellId,
          coords: { lat, lng },
          ...summarizeRoute([{ segment_id: `gps-${cellId}`, cell_id: cellId, name: areaName, elevation_m: 0, hairpins: 0, lat, lng, weather: data.weather || (await fetchOpenMeteoWeather(lat, lng)), active_reports: normalizedReports }]),
        });
        setSelectedRouteId(GPS_ROUTE_ID);
        notify(`Live GPS synced for ${areaName}`);
        return;
      }
      throw new Error('No API_BASE');
    } catch {
      const weather = await fetchOpenMeteoWeather(lat, lng).catch(() => ({ temperature_2m: 16, relative_humidity_2m: 82, dew_point_2m: 13.5, visibility: 1200 }));
      setGpsRoute({
        route_id: GPS_ROUTE_ID,
        name: `GPS · ${areaName}`,
        distance_km: 5,
        cell_id: cellId,
        coords: { lat, lng },
        ...summarizeRoute([{ segment_id: `gps-${cellId}`, cell_id: cellId, name: areaName, elevation_m: 0, hairpins: 0, lat, lng, weather, active_reports: [] }]),
      });
      setSelectedRouteId(GPS_ROUTE_ID);
      notify(`Loaded Open-Meteo for ${areaName}`);
    } finally {
      setIsSyncing(false);
    }
  }, [notify]);

  useEffect(() => { if (coords) loadGpsCorridor(coords); }, [coords, loadGpsCorridor]);

  const mutateActiveRoute = (updater) => {
    if (isGpsMode) {
      setGpsRoute((prev) => (prev ? { ...prev, ...summarizeRoute(updater(prev.segments)) } : prev));
    } else {
      setRoutes((prev) => {
        const current = prev[selectedRouteId];
        return current ? { ...prev, [selectedRouteId]: { ...current, ...summarizeRoute(updater(current.segments)) } } : prev;
      });
    }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    const now = Date.now();
    if (now - lastSubmitAt < REPORT_COOLDOWN_MS) {
      notify(`Please wait ${Math.ceil((REPORT_COOLDOWN_MS - (now - lastSubmitAt)) / 1000)}s`, 'warn');
      return;
    }
    const hazardObj = HAZARD_TYPES.find((h) => h.label === selectedHazard) || HAZARD_TYPES[0];
    const targetSeg = activeRoute.segments.find((s) => s.segment_id === reportSegmentId) || activeRoute.segments[0];
    mutateActiveRoute((segments) =>
      segments.map((seg) =>
        seg.segment_id !== targetSeg.segment_id
          ? seg
          : {
              ...seg,
              active_reports: selectedHazard === 'Clear Road' ? [] : [...seg.active_reports, { report_id: `rep_${now}`, cell_id: seg.cell_id, hazard_type: selectedHazard, visibility_meters: hazardObj.vis, upvotes: 1, expires_in_mins: 90 }],
            }
      )
    );
    setLastSubmitAt(now);
    setShowReportModal(false);
    notify('Report broadcast (TTL: 90m)');
  };

  const handleConfirmReport = (segmentId, reportId) => {
    if (confirmedIds.has(reportId)) return;
    setConfirmedIds((prev) => new Set(prev).add(reportId));
    mutateActiveRoute((segments) =>
      segments.map((seg) =>
        seg.segment_id !== segmentId
          ? seg
          : { ...seg, active_reports: seg.active_reports.map((r) => (r.report_id === reportId ? { ...r, upvotes: r.upvotes + 1, expires_in_mins: Math.min(240, r.expires_in_mins + 45) } : r)) }
      )
    );
    notify('Confirmed · TTL extended +45m');
  };

  const handleSimulateFogSurge = () => {
    const targetId = activeRoute.segments[Math.min(2, activeRoute.segments.length - 1)].segment_id;
    mutateActiveRoute((segments) =>
      segments.map((seg) =>
        seg.segment_id !== targetId
          ? seg
          : { ...seg, weather: { ...seg.weather, temperature_2m: 12, dew_point_2m: 11.7, visibility: 20 }, active_reports: [{ report_id: `sim_${Date.now()}`, hazard_type: 'Dense Fog', visibility_meters: 20, upvotes: 3, expires_in_mins: 90 }] }
      )
    );
    notify('Demo: Sudden mist surge simulated');
  };

  const segColor = (s) => (s === 'RED' ? 'bg-rose-500' : s === 'AMBER' ? 'bg-amber-400' : 'bg-emerald-500');
  const badgeStyle = (s) => (s === 'RED' ? 'bg-rose-500/15 text-rose-300 border-rose-500/40' : s === 'AMBER' ? 'bg-amber-500/15 text-amber-300 border-amber-500/40' : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20">
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30"><CloudFog className="w-5 h-5" /></div>
            <div>
              <h1 className="font-bold text-lg tracking-tight">HillSafe</h1>
              <p className="text-xs text-slate-400">{isGpsMode ? `Cell ${gpsRoute?.cell_id} · GPS Active` : 'Global GPS & Ghat Risk Monitor'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {demoEnabled && (
              <button onClick={handleSimulateFogSurge} className="hidden sm:flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl bg-slate-900 border border-amber-500/30 text-amber-300"><Zap className="w-3.5 h-3.5" /> Fog Surge</button>
            )}
            <button onClick={() => { setReportSegmentId(activeRoute.segments[0]?.segment_id || 'seg-1'); setShowReportModal(true); }} className="flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl bg-sky-400 text-slate-950"><PlusCircle className="w-4 h-4" /> Report</button>
          </div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button onClick={requestLocation} disabled={locLoading} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium border border-sky-400/50 bg-sky-500/15 text-sky-200 whitespace-nowrap"><MapPin className="w-4 h-4" /> {locLoading ? 'Locating...' : coords ? `GPS · ${coords.lat}, ${coords.lng}` : 'Use My GPS'}</button>
          {Object.values(routes).map((r) => (
            <button key={r.route_id} onClick={() => setSelectedRouteId(r.route_id)} className={`px-4 py-2 rounded-xl text-sm font-medium border whitespace-nowrap ${r.route_id === selectedRouteId ? 'bg-sky-500/15 border-sky-400/60 text-sky-200' : 'bg-slate-900/70 border-slate-800 text-slate-400'}`}>{r.name}</button>
          ))}
        </div>
        <section className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400"><span>{activeRoute.name}</span><span>Peak {activeRoute.overall_risk_score}/100</span></div>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${activeRoute.segments.length}, minmax(0, 1fr))` }}>
            {activeRoute.segments.map((seg) => (<a key={seg.segment_id} href={`#${seg.segment_id}`} className={`h-2.5 rounded-full ${segColor(seg.status)}`} />))}
          </div>
        </section>
        <section className="grid sm:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5"><span className="text-xs uppercase text-slate-400">Corridor Risk</span><div className="text-4xl font-extrabold mt-2">{activeRoute.overall_risk_score}<span className="text-sm text-slate-500"> / 100</span></div></div>
          <div className="sm:col-span-2 rounded-2xl bg-slate-900/80 border border-slate-800 p-5"><div className="flex items-center gap-2 text-sky-400 text-xs font-semibold uppercase mb-2"><Sparkles className="w-4 h-4" /> Departure Advisory</div><p className="text-sm sm:text-base">{activeRoute.advisor_message}</p></div>
        </section>
        <section className="space-y-3">
          {activeRoute.segments.map((seg) => (
            <div id={seg.segment_id} key={seg.segment_id} className="rounded-2xl bg-slate-900/75 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between"><div className="flex items-center gap-2.5"><h3 className="font-semibold">{seg.name}</h3><span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${badgeStyle(seg.status)}`}>{seg.status} · {seg.risk_score}</span></div></div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                {seg.elevation_m > 0 && <span className="flex items-center gap-1"><Mountain className="w-3.5 h-3.5" />{seg.elevation_m}m</span>}
                <span className="flex items-center gap-1"><Eye className="w-3.5 h-3.5" />{seg.weather?.visibility ?? 1000}m vis</span>
                <span>{seg.weather?.temperature_2m ?? 18}°C / dew {seg.weather?.dew_point_2m ?? 12}°C</span>
              </div>
              {seg.active_reports.length > 0 ? seg.active_reports.map((rep) => (
                <div key={rep.report_id} className="flex items-center justify-between bg-slate-950/70 rounded-xl px-3.5 py-2.5 border border-slate-800 text-xs">
                  <div className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-400" /><span>{rep.hazard_type} (~{rep.visibility_meters}m)</span><span className="text-slate-500 flex items-center gap-1"><Clock className="w-3 h-3" />{rep.expires_in_mins}m left</span></div>
                  <button onClick={() => handleConfirmReport(seg.segment_id, rep.report_id)} disabled={confirmedIds.has(rep.report_id)} className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-sky-300 disabled:text-slate-500"><ThumbsUp className="w-3 h-3" /> Confirm ({rep.upvotes})</button>
                </div>
              )) : <div className="flex items-center gap-1.5 text-xs text-emerald-400/80"><CheckCircle2 className="w-3.5 h-3.5" /> No active hazard reports</div>}
            </div>
          ))}
        </section>
      </main>
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) setShowReportModal(false); }}>
          <form onSubmit={handleSubmitReport} className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-5">
            <div className="flex items-center justify-between"><div className="flex items-center gap-2"><ShieldAlert className="w-5 h-5 text-sky-400" /><h3 className="font-bold text-lg">Live Ghat Report</h3></div><button type="button" onClick={() => setShowReportModal(false)}><X className="w-5 h-5" /></button></div>
            <select value={reportSegmentId} onChange={(e) => setReportSegmentId(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm">{activeRoute.segments.map((s) => (<option key={s.segment_id} value={s.segment_id}>{s.name}</option>))}</select>
            <div className="grid grid-cols-2 gap-2">{HAZARD_TYPES.map((h) => (<button key={h.label} type="button" onClick={() => setSelectedHazard(h.label)} className={`p-3 rounded-xl border text-left text-sm font-medium ${selectedHazard === h.label ? h.tone : 'bg-slate-950 border-slate-800 text-slate-400'}`}><div>{h.label}</div><div className="text-[11px] opacity-75">~{h.vis}m vis</div></button>))}</div>
            <button type="submit" className="w-full py-3 rounded-xl bg-sky-400 text-slate-950 font-semibold text-sm">Broadcast Alert (90m TTL)</button>
          </form>
        </div>
      )}
      {toast && <div className="fixed bottom-5 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-sky-400 text-slate-950 z-50">{toast.text}</div>}
    </div>
  );
}
