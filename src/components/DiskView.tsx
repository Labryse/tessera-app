// Where the space went: installed games from biggest to smallest, each drive's
// fill, and the ones not played in a long while marked as safe to remove. Removing
// is left to the store (or Windows), never done by Tessera.
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { FolderOpen, HardDrive, Ruler, Trash2 } from 'lucide-react';
import { useStore } from '../store';
import { api, isDesktop, type Drive } from '../lib/backend';
import { PLATFORMS, lastPlayed, totalMinutes, type Game } from '../data/library';
import { ago, bytes, gb } from '../lib/format';
import { Cover } from './bits';
import { t as tr } from '../lib/i18n';

const DAY = 86_400_000;
/** not opened in half a year, or never in the month since it was installed, and not in progress */
export function removable(g: Game, now = Date.now()) {
  // a ROM is a small file, not something to uninstall
  if (!g.installed || g.status === 'playing' || PLATFORMS[g.platform]?.kind === 'system') return false;
  const last = lastPlayed(g);
  if (last) return now - last.getTime() > 180 * DAY;
  return totalMinutes(g) === 0 && now - new Date(g.addedAt).getTime() > 30 * DAY;
}

const driveOf = (g: Game) => (g.installDir && /^[a-z]:/i.test(g.installDir) ? g.installDir.slice(0, 2).toUpperCase() : null);

// SAMPLE: the browser demo has no drives to ask
const SAMPLE_DRIVES: Drive[] = [
  { letter: 'C:', name: 'Windows', total: 1000 * 1024 ** 3, free: 212 * 1024 ** 3 },
  { letter: 'D:', name: 'Oyunlar', total: 2000 * 1024 ** 3, free: 640 * 1024 ** 3 },
];

export function DiskView() {
  const { games, update, notify, demo, go } = useStore();
  const [drives, setDrives] = useState<Drive[] | null>(demo ? SAMPLE_DRIVES : null);
  const [only, setOnly] = useState<'all' | 'removable'>('all');
  const [measuring, setMeasuring] = useState<{ done: number; of: number } | null>(null);
  useEffect(() => {
    if (!isDesktop) return;
    api.diskDrives().then(setDrives).catch(() => setDrives([]));
  }, []);

  const installed = useMemo(() => games.filter((g) => g.installed).sort((a, b) => (b.sizeGB ?? -1) - (a.sizeGB ?? -1)), [games]);
  const sized = installed.filter((g) => g.sizeGB != null);
  const unsized = installed.filter((g) => g.sizeGB == null && g.installDir);
  const total = sized.reduce((a, g) => a + (g.sizeGB ?? 0), 0);
  const spare = installed.filter((g) => removable(g));
  const spareGB = spare.reduce((a, g) => a + (g.sizeGB ?? 0), 0);
  const biggest = sized[0]?.sizeGB ?? 1;
  const list = only === 'removable' ? spare : installed;

  // games per drive, for the bars
  const perDrive = new Map<string, number>();
  for (const g of sized) { const d = driveOf(g); if (d) perDrive.set(d, (perDrive.get(d) ?? 0) + (g.sizeGB ?? 0) * 1024 ** 3); }
  const shownDrives = (drives ?? []).filter((d) => perDrive.has(d.letter) || demo);

  const measure = async () => {
    if (demo) { notify(tr('Boyutlar masaüstü uygulamasında ölçülür')); return; }
    setMeasuring({ done: 0, of: unsized.length });
    let i = 0;
    for (const g of unsized) {
      const b = await api.measureSize(g.id).catch(() => null);
      if (b) update(g.id, { sizeGB: b / 1024 ** 3 });
      setMeasuring({ done: ++i, of: unsized.length });
    }
    setMeasuring(null);
  };
  const remove = (g: Game) => {
    if (demo) { notify(tr('{0}: kaldırma, mağazanın kendi ekranında yapılır', g.title)); return; }
    api.uninstallGame(g.id).then(() => notify(tr('{0} için {1} açıldı', g.title, g.platform === 'steam' ? 'Steam' : g.platform === 'epic' ? 'Epic' : g.platform === 'gog' ? 'GOG Galaxy' : tr('Windows uygulamaları')))).catch((e) => notify(String(e)));
  };
  const folder = (g: Game) => { if (!demo) api.openGameFolder(g.id).catch((e) => notify(String(e))); };

  return (
    <div className="page disk-page">
      <header className="title-row">
        <div><h1>{tr('Disk alanı')}</h1></div>
        {unsized.length > 0 && (
          <button className="btn btn-sm" onClick={measure} disabled={!!measuring}>
            <Ruler size={14} strokeWidth={1.8} /> {measuring ? tr('Ölçülüyor {0}/{1}', measuring.done, measuring.of) : tr('{0} oyunu ölç', unsized.length)}
          </button>
        )}
      </header>

      <section className="kpis" aria-label={tr('Özet')}>
        <div><span className="kpi-label">{tr('Yüklü oyun')}</span><span className="kpi-value num">{installed.length}</span></div>
        <div><span className="kpi-label">{tr('Kapladığı yer')}</span><span className="kpi-value num">{gb(total)}</span>{unsized.length > 0 && <span className="kpi-sub">{tr('{0} oyunun boyutu bilinmiyor', unsized.length)}</span>}</div>
        <div><span className="kpi-label">{tr('Kaldırılabilir')}</span><span className="kpi-value num">{spare.length ? gb(spareGB) : '—'}</span>{spare.length > 0 && <span className="kpi-sub">{tr('{0} oyun', spare.length)}</span>}</div>
      </section>

      {shownDrives.length > 0 && (
        <section className="disk-drives" aria-label={tr('Sürücüler')}>
          {shownDrives.map((d) => {
            const mine = demo ? (d.total - d.free) * 0.55 : (perDrive.get(d.letter) ?? 0);
            const other = Math.max(0, d.total - d.free - mine);
            return (
              <div key={d.letter} className="disk-drive">
                <div className="disk-drive-head">
                  <HardDrive size={16} strokeWidth={1.8} />
                  <b>{d.letter}</b>
                  {d.name && <span className="muted">{d.name}</span>}
                  <span className="disk-free num">{tr('{0} boş', bytes(d.free))} · {bytes(d.total)}</span>
                </div>
                <div className="disk-bar" role="img" aria-label={tr('{0}: oyunlar {1}, boş {2}', d.letter, bytes(mine), bytes(d.free))}>
                  <span className="disk-bar-games" style={{ width: `${(mine / d.total) * 100}%` }} />
                  <span className="disk-bar-other" style={{ width: `${(other / d.total) * 100}%` }} />
                </div>
                <div className="disk-legend"><span className="is-games">{tr('Oyunlar')} {bytes(mine)}</span><span className="is-other">{tr('Diğer')}</span><span className="is-free">{tr('Boş')}</span></div>
              </div>
            );
          })}
        </section>
      )}

      <section className="panel disk-list">
        <div className="panel-head">
          <div className="segmented segmented-text" role="group" aria-label={tr('Göster')}>
            <button aria-pressed={only === 'all'} onClick={() => setOnly('all')}>{tr('Hepsi')} <span className="num">{installed.length}</span></button>
            <button aria-pressed={only === 'removable'} onClick={() => setOnly('removable')}>{tr('Kaldırılabilir')} <span className="num">{spare.length}</span></button>
          </div>
        </div>
        {list.length === 0 && <p className="muted disk-none">{only === 'removable' ? tr('Uzun süredir açılmayan yüklü oyun yok.') : tr('Yüklü oyun yok.')}</p>}
        <ol className="disk-rows">
          {list.map((g, i) => {
            const last = lastPlayed(g);
            const spareOne = removable(g);
            return (
              <li key={g.id} className={`disk-row ${spareOne ? 'is-spare' : ''}`} style={{ '--i': Math.min(i, 20) } as CSSProperties}>
                <button className="disk-game" onClick={() => go({ name: 'game', id: g.id })}>
                  <Cover game={g} className="disk-cover" />
                  <span className="disk-name">
                    <b>{g.title}</b>
                    <span className="muted">{PLATFORMS[g.platform].name} · {last ? tr('Son oynama {0}', ago(last)) : tr('Hiç oynanmadı')}</span>
                  </span>
                </button>
                <span className="disk-size">
                  <span className="disk-size-bar"><span style={{ width: `${g.sizeGB != null ? Math.max(2, (g.sizeGB / biggest) * 100) : 0}%` }} /></span>
                  <b className="num">{gb(g.sizeGB)}</b>
                </span>
                {spareOne ? <span className="disk-tag">{tr('Kaldırılabilir')}</span> : <span />}
                <span className="disk-acts">
                  {g.installDir && <button className="icon-btn" onClick={() => folder(g)} title={tr('Klasörü aç')} aria-label={tr('Klasörü aç')}><FolderOpen size={15} strokeWidth={1.8} /></button>}
                  <button className="icon-btn" onClick={() => remove(g)} title={tr('Kaldır')} aria-label={tr('{0} oyununu kaldır', g.title)}><Trash2 size={15} strokeWidth={1.8} /></button>
                </span>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
