// Moving over from Playnite: its library is read (never written), matched to the
// games already here, and what the user kept there — playtimes, categories,
// favourites, scores, notes, completion states — comes along. A daily copy is
// taken first, so the whole import can be undone from Settings.
import { useEffect, useMemo, useState } from 'react';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { FolderOpen } from 'lucide-react';
import { Modal } from './Modal';
import { Toggle } from './bits';
import { useStore } from '../store';
import { api, type PnGame, type PnNew } from '../lib/backend';
import { STATUSES, type Game, type Status } from '../data/library';
import { t as tr } from '../lib/i18n';

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[™®©]/g, '').replace(/[^a-z0-9]+/g, '');

/** Playnite's completion states, by their usual names in English and Turkish */
function guessStatus(name: string): Status | null {
  const n = name.toLowerCase();
  if (/not played|oynanmad|oynanmam|hiç/.test(n)) return null;
  if (/plan|sırada|liste/.test(n)) return 'backlog';
  if (/on hold|beklem|ara ver|paused/.test(n)) return 'paused';
  if (/abandon|bırak|terk|dropped/.test(n)) return 'dropped';
  if (/playing|oynanıyor|oynuyor/.test(n)) return 'playing';
  if (/beaten|bitir|bitti/.test(n)) return 'completed';
  if (/complet|tamamla|100/.test(n)) return 'hundred';
  if (/played|oynand/.test(n)) return 'played';
  return null;
}

/** Playnite scores 0–100; Tessera rates 0–10 in half steps */
const toRating = (s: number) => Math.round(s / 5) / 2;

type Opts = { times: boolean; categories: boolean; favorites: boolean; scores: boolean; notes: boolean; statuses: boolean; tags: boolean; add: boolean; hidden: boolean };
const DEFAULTS: Opts = { times: true, categories: true, favorites: true, scores: true, notes: true, statuses: true, tags: false, add: true, hidden: false };

export function PlayniteImport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { games, byId, update, refresh, notify, addCollection, collections } = useStore();
  const [lib, setLib] = useState<{ folder: string; games: PnGame[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opts, setOpts] = useState<Opts>(DEFAULTS);
  const [map, setMap] = useState<Record<string, Status | ''>>({});

  const take = (l: { folder: string; games: PnGame[] }) => {
    setLib(l);
    const names = [...new Set(l.games.map((g) => g.status).filter((s): s is string => !!s))];
    setMap(Object.fromEntries(names.map((n) => [n, guessStatus(n) ?? ''])));
  };
  const load = async (path?: string) => {
    setBusy(true);
    setErr(null);
    try { take(await api.playniteRead(path)); } catch (e) { setErr(String(e)); setLib(null); }
    setBusy(false);
  };
  useEffect(() => {
    if (!open) return;
    let live = true;
    api.playniteRead().then((l) => live && take(l)).catch((e) => live && setErr(String(e)));
    return () => { live = false; };
  }, [open]);

  const pick = async () => {
    const dir = await openDialog({ directory: true, multiple: false, title: tr('Playnite klasörü') });
    if (dir && !Array.isArray(dir)) load(dir);
  };

  // each Playnite game paired with the one here: same store id, else same name
  const pairs = useMemo(() => {
    if (!lib) return [];
    const byName = new Map<string, Game>();
    for (const g of games) if (!byName.has(norm(g.title))) byName.set(norm(g.title), g);
    return lib.games
      .filter((p) => opts.hidden || !p.hidden)
      .map((p) => ({ p, g: (p.store && p.gameId ? byId.get(`${p.store}:${p.gameId}`) : undefined) ?? byName.get(norm(p.name)) ?? null }));
  }, [lib, games, byId, opts]);
  const matched = pairs.filter((x) => x.g).length;
  const fresh = pairs.length - matched;

  const userFor = (p: PnGame, g: Game | null) => {
    const u: Partial<Game> = {};
    if (opts.favorites && p.favorite) u.favorite = true;
    if (opts.scores && p.score != null && p.score > 0 && g?.rating == null) u.rating = toRating(p.score);
    const st = opts.statuses && p.status ? map[p.status] : '';
    if (st) u.status = st;
    if (opts.categories && p.categories.length) u.collections = [...new Set([...(g?.collections ?? []), ...p.categories])];
    if (opts.tags && p.tags.length) u.tags = [...new Set([...(g?.tags ?? []), ...p.tags])];
    if (opts.notes && p.notes && !g?.notes.some((n) => n.text === p.notes)) {
      const note = { id: `pn-${p.id}`, date: new Date((p.lastPlayed ?? p.added ?? Date.now() / 1000) * 1000).toISOString(), text: p.notes };
      u.notes = [...(g?.notes ?? []), note];
    }
    return u;
  };

  const run = async () => {
    if (!lib) return;
    setBusy(true);
    try {
      // the whole import can be undone from Settings › Data
      await api.snapshotTake().catch(() => null);
      if (opts.categories) {
        const have = new Set(collections.map((c) => c.id));
        for (const name of new Set(pairs.flatMap((x) => x.p.categories))) if (!have.has(name)) addCollection(name);
      }
      let changed = 0;
      for (const { p, g } of pairs) {
        if (!g) continue;
        const patch = userFor(p, g);
        if (Object.keys(patch).length) { update(g.id, patch); changed++; }
      }
      if (opts.times) {
        const items = pairs.filter((x) => x.g && x.p.minutes > 0).map((x): [string, number, number | null] => [x.g!.id, x.p.minutes, x.p.lastPlayed]);
        if (items.length) changed += await api.playniteTimes(items);
      }
      let added = 0;
      if (opts.add) {
        const list: PnNew[] = pairs.filter((x) => !x.g).map(({ p }) => ({
          id: p.id, name: p.name, store: p.store, gameId: p.gameId, minutes: opts.times ? p.minutes : 0, lastPlayed: opts.times ? p.lastPlayed : null,
          added: p.added, installed: p.installed, installDir: p.installDir, exe: p.exe, user: userFor(p, null),
        }));
        if (list.length) added = await api.playniteAdd(list);
      }
      await refresh();
      if (added) api.fillMissing().catch(() => null);
      notify(tr('Playnite: {0} oyun eşleşti · {1} oyun eklendi', matched, added));
      onClose();
    } catch (e) { notify(String(e)); }
    setBusy(false);
  };

  const set = (k: keyof Opts) => (v: boolean) => setOpts((o) => ({ ...o, [k]: v }));
  const states = Object.keys(map);

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} label={tr('Playnite’tan aktar')} title={tr('Playnite’tan aktar')} size="md" className="pn-import">
      {!lib && !err && <p className="pn-wait">{tr('Playnite kütüphanesi okunuyor…')}</p>}
      {err && (
        <div className="pn-err">
          <p>{err}</p>
          <button className="btn btn-sm" onClick={pick} disabled={busy}><FolderOpen size={14} strokeWidth={1.8} /> {tr('Klasör seç')}</button>
        </div>
      )}
      {lib && (
        <>
          <div className="pn-sum">
            <span><b>{pairs.length}</b>{tr('oyun')}</span>
            <span><b>{matched}</b>{tr('kütüphanende var')}</span>
            <span><b>{fresh}</b>{tr('yeni')}</span>
          </div>
          <p className="pn-folder" title={lib.folder}>{lib.folder} <button className="link-btn" onClick={pick} disabled={busy}>{tr('Değiştir')}</button></p>
          <div className="set-group">
            <Toggle label={tr('Oyun süreleri')} on={opts.times} onChange={set('times')} />
            <Toggle label={tr('Kategoriler')} hint={tr('Koleksiyon olarak gelir')} on={opts.categories} onChange={set('categories')} />
            <Toggle label={tr('Favoriler')} on={opts.favorites} onChange={set('favorites')} />
            <Toggle label={tr('Puanlar')} hint={tr('Puan verdiğin oyunlara dokunulmaz')} on={opts.scores} onChange={set('scores')} />
            <Toggle label={tr('Notlar')} on={opts.notes} onChange={set('notes')} />
            <Toggle label={tr('Etiketler')} on={opts.tags} onChange={set('tags')} />
            <Toggle label={tr('Durumlar')} on={opts.statuses} onChange={set('statuses')} />
            {opts.statuses && states.length > 0 && (
              <div className="pn-map">
                {states.map((s) => (
                  <label key={s} className="pn-map-row">
                    <span>{s}</span>
                    <select value={map[s]} onChange={(e) => setMap((m) => ({ ...m, [s]: e.target.value as Status | '' }))}>
                      <option value="">{tr('Aktarma')}</option>
                      {STATUSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="set-group">
            <Toggle label={tr('Kütüphanede olmayanları ekle')} hint={tr('{0} oyun', fresh)} on={opts.add} onChange={set('add')} />
            <Toggle label={tr('Gizlenen oyunlar da gelsin')} on={opts.hidden} onChange={set('hidden')} />
          </div>
        </>
      )}
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>{tr('Vazgeç')}</button>
        <button className="btn btn-primary" onClick={run} disabled={!lib || busy || !pairs.length}>{tr('Aktar')}</button>
      </div>
    </Modal>
  );
}
