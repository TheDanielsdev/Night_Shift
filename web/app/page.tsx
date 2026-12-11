'use client';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
type Row = { id: string; title: string; company: string; location: string; source: string; url: string; status: string; matchScore: number | null; matchReason: string | null; applyNote: string | null };
type Full = Row & { description: string; tailoredCv: string | null; coverLetter: string | null };
type Stats = { total: number; byStatus: Record<string, number>; bySource: { name: string; n: number; byStatus: Record<string, number> }[]; byLocation: { name: string; n: number }[]; heat: number[][] };
type Config = { scoreModel: string; tailorModel: string; minScore: number; batch: number; dryRun: boolean; telegram: boolean; slugs: Record<string, string[]>; targets: { titleKeywords: string[]; excludeKeywords: string[]; locations: string[]; needsSponsorship: boolean; minSeniority: string; notes: string }; profile: { name: string; roles: number; skills: number } };

const VIEWS = ['Overview', 'Queue', 'Applications', 'Sources', 'Settings'] as const;
type View = (typeof VIEWS)[number];
const ACTIVE = 'queued,approved,applying,needs_attention,applied';
const CHIPS: [string, string][] = [['Active', ACTIVE], ['All', ''], ['Needs you', 'needs_attention'], ['Applying', 'applying,approved'], ['Applied', 'applied'], ['Skipped', 'skipped'], ['Filtered out', 'rejected'], ['Waiting to be scored', 'new'], ['Failed', 'failed']];
const LABEL: Record<string, string> = { new: 'Waiting', rejected: 'Filtered out', queued: 'In queue', approved: 'Approved', applying: 'Applying', applied: 'Applied', skipped: 'Skipped', needs_attention: 'Needs you', failed: 'Failed' };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const BLOCKS = ['00:00', '06:00', '12:00', '18:00'];

async function api<T>(path: string, method = 'GET'): Promise<T> {
  const r = await fetch(API + path, { method, cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
async function copyText(t: string) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); }
}

function JobRow({ j, onOpen, onApply, onSkip }: { j: Row; onOpen: (id: string) => void; onApply: (id: string) => void; onSkip: (id: string) => void }) {
  const canApply = !['applying', 'applied'].includes(j.status);
  return (
    <article className="jr" tabIndex={0} onClick={() => onOpen(j.id)} onKeyDown={e => { if (e.key === 'Enter') onOpen(j.id); }}>
      <div className={'score s-' + j.status}>{j.matchScore ?? '–'}</div>
      <div className="meta"><b>{j.title}</b><span>{j.company} · {j.location || 'Location not listed'} · {j.source}</span><small>{j.applyNote || j.matchReason}</small></div>
      <span className={'chip c-' + j.status}>{LABEL[j.status] ?? j.status}</span>
      <div className="acts">
        {canApply && <button className="go" onClick={e => { e.stopPropagation(); onApply(j.id); }}>Apply</button>}
        {j.status === 'queued' && <button className="skip" onClick={e => { e.stopPropagation(); onSkip(j.id); }}>Skip</button>}
      </div>
    </article>
  );
}

function Drawer({ id, cfg, onClose, onChanged, onApply, onToast }: { id: string; cfg: Config | null; onClose: () => void; onChanged: () => void; onApply: (id: string) => Promise<void>; onToast: (t: string) => void }) {
  const [j, setJ] = useState<Full | null>(null);
  const [tab, setTab] = useState<'CV' | 'Cover letter' | 'Job description' | 'Activity'>('CV');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setJ(await api<Full>(`/jobs/${id}`)); } catch { /* ignore */ } }, [id]);
  useEffect(() => { setJ(null); load(); }, [load]);
  useEffect(() => { if (j?.status === 'applying') { const t = setInterval(() => { load(); onChanged(); }, 4000); return () => clearInterval(t); } }, [j?.status, load, onChanged]);

  const tailor = async () => {
    setBusy(true);
    try { setJ(await api<Full>(`/jobs/${id}/tailor`, 'POST')); onToast('Tailored for this job.'); onChanged(); }
    catch { onToast('Tailoring failed. Check the API terminal for the error.'); }
    setBusy(false);
  };
  const mark = async (what: 'applied' | 'skip') => { await api(`/jobs/${id}/${what}`, 'POST').catch(() => null); await load(); onChanged(); };

  if (!j) return (<><div className="scrim" onClick={onClose} /><aside className="drawer"><button className="x" onClick={onClose}>Close</button><p className="empty">Loading…</p></aside></>);
  const text = tab === 'CV' ? j.tailoredCv : tab === 'Cover letter' ? j.coverLetter : tab === 'Job description' ? j.description : null;
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Job details">
        <button className="x" onClick={onClose}>Close</button>
        <h2>{j.title}</h2>
        <p className="sub">{j.company} · {j.location || 'Location not listed'} · {j.source}</p>
        <div className="badges"><span className={'chip c-' + j.status}>{LABEL[j.status] ?? j.status}</span>{j.matchScore != null && <span className="chip">Match {j.matchScore}/100</span>}</div>
        {j.matchReason && <p className="why">{j.matchReason}</p>}
        {cfg?.dryRun && <p className="note">Dry run is on: Apply fills the form and uploads your CV but does not submit. Set APPLY_DRY_RUN=false in api/.env to submit for real.</p>}
        <div className="acts-bar">
          <button className="go" disabled={j.status === 'applying'} onClick={async () => { await onApply(j.id); load(); }}>{j.status === 'applying' ? 'Applying…' : 'Apply automatically'}</button>
          <button className="ghost" disabled={busy} onClick={tailor}>{busy ? 'Tailoring…' : j.tailoredCv ? 'Tailor again' : 'Tailor CV and letter'}</button>
          <a className="ghost" href={j.url} target="_blank" rel="noreferrer">Open posting</a>
        </div>
        <div className="tabs" role="tablist">{(['CV', 'Cover letter', 'Job description', 'Activity'] as const).map(t => (<button key={t} role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>))}</div>
        <div className="doc">
          {tab === 'Activity' ? (
            <div>
              <p><b>Status:</b> {LABEL[j.status] ?? j.status}</p>
              <p><b>Notes:</b> {j.applyNote || 'Nothing recorded yet.'}</p>
              {j.applyNote && <p><a className="lnk" href={`${API}/jobs/${j.id}/screenshot`} target="_blank" rel="noreferrer">View form screenshot</a></p>}
              <div className="acts-bar"><button className="ghost" onClick={() => mark('applied')}>Mark as applied</button>{j.status !== 'skipped' && <button className="ghost" onClick={() => mark('skip')}>Skip this job</button>}</div>
            </div>
          ) : text ? <pre>{text}</pre> : <p className="empty">Nothing here yet. Press “Tailor CV and letter” to generate it for this job.</p>}
        </div>
        {text && tab !== 'Job description' && (
          <div className="acts-bar">
            <button className="ghost" onClick={async () => { await copyText(text); onToast('Copied to clipboard.'); }}>Copy</button>
            {tab === 'CV' && <a className="ghost" href={`${API}/jobs/${j.id}/cv.pdf`} target="_blank" rel="noreferrer">Download PDF</a>}
          </div>
        )}
      </aside>
    </>
  );
}

export default function Page() {
  const [view, setView] = useState<View>('Overview');
  const [stats, setStats] = useState<Stats | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [chip, setChip] = useState(ACTIVE);
  const [source, setSource] = useState('');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [down, setDown] = useState(false);
  const [toast, setToast] = useState('');

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (view === 'Queue') p.set('status', 'queued');
    else if (view === 'Overview') { p.set('status', 'queued'); p.set('limit', '5'); }
    else if (chip) p.set('status', chip);
    if (view === 'Sources' && source) p.set('source', source);
    if (q && (view === 'Applications' || view === 'Queue' || view === 'Sources')) p.set('q', q);
    return p.toString();
  }, [view, chip, source, q]);

  const loadStats = useCallback(async () => { try { setStats(await api<Stats>('/stats')); setDown(false); } catch { setDown(true); } }, []);
  const loadRows = useCallback(async () => {
    if (view === 'Settings' || (view === 'Sources' && !source)) { setRows([]); return; }
    try { setRows(await api<Row[]>('/jobs?' + query)); } catch { setDown(true); }
  }, [view, source, query]);
  const refresh = useCallback(() => { loadStats(); loadRows(); }, [loadStats, loadRows]);

  useEffect(() => { loadStats(); api<Config>('/config').then(setCfg).catch(() => null); const t = setInterval(loadStats, 15000); return () => clearInterval(t); }, [loadStats]);
  useEffect(() => { loadRows(); const t = setInterval(loadRows, 15000); return () => clearInterval(t); }, [loadRows]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 4500); return () => clearTimeout(t); } }, [toast]);

  const go = (v: View, o: { chip?: string; source?: string; q?: string } = {}) => { setView(v); setChip(o.chip ?? (v === 'Sources' ? '' : ACTIVE)); setSource(o.source ?? ''); setQ(o.q ?? ''); };
  const apply = async (id: string) => {
    try { await api(`/jobs/${id}/apply`, 'POST'); setToast('Applying in the background. The status updates on its own.'); } catch { setToast('Could not start the application. Is the API running?'); }
    refresh();
  };
  const skip = async (id: string) => { await api(`/jobs/${id}/skip`, 'POST').catch(() => null); refresh(); };

  const n = (k: string) => stats?.byStatus[k] ?? 0;
  const total = stats?.total || 0;
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  const heat = stats?.heat ?? [];
  const hmax = Math.max(1, ...heat.flat());
  const level = (v: number) => (v === 0 ? 0 : Math.ceil((v / hmax) * 3));
  const smax = Math.max(1, ...(stats?.bySource.map(s => s.n) ?? [1]));
  const lmax = Math.max(1, ...(stats?.byLocation.map(s => s.n) ?? [1]));
  const list = (items: Row[], empty: string) => (items.length === 0 ? <p className="empty">{empty}</p> : items.map(j => <JobRow key={j.id} j={j} onOpen={setOpenId} onApply={apply} onSkip={skip} />));
  const filters = (
    <div className="filters">
      <input className="search" placeholder="Search title, company or location" value={q} onChange={e => setQ(e.target.value)} aria-label="Search jobs" />
      {view !== 'Queue' && <div className="chips">{CHIPS.map(([l, v]) => (<button key={l} className={'fchip' + (chip === v ? ' on' : '')} onClick={() => setChip(v)}>{l}</button>))}</div>}
    </div>
  );

  return (
    <main className="shell">
      <header className="top">
        <h1>Nightshift</h1>
        <nav className="pills" aria-label="Sections">{VIEWS.map(t => (<button key={t} className={t === view ? 'on' : ''} onClick={() => go(t)}>{t}{t === 'Queue' && n('queued') > 0 ? ` (${n('queued')})` : ''}{t === 'Applications' && n('needs_attention') > 0 ? ` • ${n('needs_attention')}` : ''}</button>))}</nav>
        <button className="plus" aria-label="Refresh" onClick={refresh}>↻</button>
      </header>
      {down && <p className="banner">Can’t reach the API at {API}. Check that the backend is running and that DASHBOARD_ORIGIN in api/.env matches this page’s address.</p>}
      <h2 className="title">{view}</h2>

      {view === 'Overview' && (<>
        <section className="kpis">
          <button className="tile" onClick={() => go('Applications', { chip: '' })}><span>Jobs discovered</span><strong>{total}</strong><i className="mint" /></button>
          <button className="tile" onClick={() => go('Queue')}><span>Awaiting your tap</span><strong>{n('queued')}</strong><i className="lilac" /></button>
          <button className="tile" onClick={() => go('Applications', { chip: 'needs_attention' })}><span>Needs you</span><strong>{n('needs_attention')}</strong><i className="sun" /></button>
          <button className="tile" onClick={() => go('Applications', { chip: 'applied' })}><span>Applied</span><strong>{n('applied')}</strong><i className="coral" /></button>
        </section>
        <section className="mid">
          <div className="card queue">
            <h3>Top matches <em>{n('queued')}</em><button className="more" onClick={() => go('Queue')}>View all</button></h3>
            {list(rows, total === 0 ? 'Fetching the first jobs. This takes a minute or two after the API starts.' : 'Nothing waiting yet. Matches appear here as they are scored and tailored.')}
          </div>
          <div className="card">
            <h3>Pipeline</h3>
            {([['Waiting to be scored', n('new'), 'lilac', 'new'], ['Filtered out', n('rejected'), 'coral', 'rejected'], ['In your queue', n('queued'), 'mint', 'queued'], ['Approved or applied', n('approved') + n('applying') + n('applied') + n('needs_attention'), 'sun', 'approved,applying,applied,needs_attention']] as const).map(([label, v, tone, c]) => (
              <button className="bar" key={label} onClick={() => go('Applications', { chip: c })}><span>{label}<b>{v} · {pct(v)}%</b></span><div><i className={tone} style={{ width: pct(v) + '%' }} /></div></button>))}
          </div>
        </section>
        <section className="white">
          <h3>Search insights <small>Live from your database. Click a bar to drill in.</small></h3>
          <div className="grid3">
            <div className="dark">
              <h4>When matches are prepared (UTC)</h4>
              <div className="heat">
                {[3, 2, 1, 0].map(b => (<div key={b}><label>{BLOCKS[b]}</label>{DAYS.map((d, k) => <i key={d} className={'h' + level(heat[b]?.[k] ?? 0)} title={`${d} ${BLOCKS[b]}: ${heat[b]?.[k] ?? 0}`} />)}</div>))}
                <div><label />{DAYS.map(d => <label key={d}>{d}</label>)}</div>
              </div>
            </div>
            <div className="lilac-card">
              <h4>Jobs found by source</h4>
              <div className="cols">{(stats?.bySource ?? []).map(s => (<button key={s.name} onClick={() => go('Sources', { source: s.name })}><i style={{ height: Math.max(6, (s.n / smax) * 100) + '%' }} title={String(s.n)} /><label>{s.name}</label></button>))}</div>
            </div>
            <div className="mint-card">
              <h4>Top locations in your matches</h4>
              {(stats?.byLocation ?? []).length === 0 && <p className="empty">No matches yet.</p>}
              {(stats?.byLocation ?? []).map(l => (<button className="row" key={l.name} onClick={() => go('Applications', { chip: ACTIVE, q: l.name === 'Unknown' ? '' : l.name })}><label>{l.name.slice(0, 14)}</label><i style={{ width: Math.max(6, (l.n / lmax) * 100) + '%' }} /></button>))}
            </div>
          </div>
        </section>
      </>)}

      {view === 'Queue' && (<div className="card">{filters}{list(rows, 'Nothing waiting. New matches appear here as they are scored and tailored.')}</div>)}
      {view === 'Applications' && (<div className="card">{filters}{list(rows, 'No jobs match this filter.')}</div>)}

      {view === 'Sources' && (<>
        <section className="srcs">
          {(stats?.bySource ?? []).map(s => (
            <button key={s.name} className={'src' + (source === s.name ? ' on' : '')} onClick={() => setSource(s.name)}>
              <b>{s.name}</b><strong>{s.n}</strong>
              <span>{s.byStatus.queued ?? 0} in queue · {s.byStatus.applied ?? 0} applied · {s.byStatus.rejected ?? 0} filtered · {s.byStatus.new ?? 0} waiting</span>
            </button>))}
          {(stats?.bySource ?? []).length === 0 && <p className="empty">No sources have returned jobs yet.</p>}
        </section>
        {source && <div className="card">{filters}{list(rows, 'No jobs match this filter.')}</div>}
        {!source && <p className="empty">Pick a source to see its jobs.</p>}
      </>)}

      {view === 'Settings' && (cfg ? (
        <div className="settings">
          <div className="card"><h3>Pipeline</h3><dl className="kv"><dt>Scoring model</dt><dd>{cfg.scoreModel}</dd><dt>Tailoring model</dt><dd>{cfg.tailorModel}</dd><dt>Minimum score to queue</dt><dd>{cfg.minScore}</dd><dt>Jobs scored per 10 minutes</dt><dd>{cfg.batch}</dd></dl></div>
          <div className="card"><h3>Automation</h3><dl className="kv"><dt>Auto-apply mode</dt><dd>{cfg.dryRun ? 'Dry run (fills forms, does not submit)' : 'Live (submits applications)'}</dd><dt>Telegram notifications</dt><dd>{cfg.telegram ? 'Connected' : 'Not set up'}</dd></dl></div>
          <div className="card"><h3>Company boards watched</h3><dl className="kv">{(['greenhouse', 'lever', 'ashby'] as const).map(k => (<Fragment key={k}><dt>{k}</dt><dd>{cfg.slugs[k].join(', ') || 'None added'}</dd></Fragment>))}</dl></div>
          <div className="card"><h3>Search targets</h3><dl className="kv"><dt>Title keywords</dt><dd>{cfg.targets.titleKeywords.join(', ')}</dd><dt>Excluded</dt><dd>{cfg.targets.excludeKeywords.join(', ')}</dd><dt>Locations</dt><dd>{cfg.targets.locations.join(', ')}</dd><dt>Needs sponsorship</dt><dd>{cfg.targets.needsSponsorship ? 'Yes' : 'No'}</dd><dt>Profile</dt><dd>{cfg.profile.name}, {cfg.profile.roles} roles, {cfg.profile.skills} skills</dd></dl></div>
          <p className="empty">Edit these in api/.env and api/profile/master-profile.json, then restart the API.</p>
        </div>) : <p className="empty">Loading settings…</p>)}

      {openId && <Drawer id={openId} cfg={cfg} onClose={() => setOpenId(null)} onChanged={refresh} onApply={apply} onToast={setToast} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}