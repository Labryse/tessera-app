import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { Bug, CloudUpload, Check, Database, Download, Upload, Info, LayoutGrid, Link2, Moon, Palette, Play, Sun, Volume2, X } from 'lucide-react';
import { isLightTheme, useStore, THEMES, type SettingsSection, type ThemeId } from '../store';
import { Modal } from './Modal';
import { AccountsPanel } from './AccountsReal';
import { SaveSync } from './SaveSync';
import { PlayniteImport } from './PlayniteImport';
import { Mark, Toggle } from './bits';
import { api, isDesktop, type ShellPrefs, type Snapshot } from '../lib/backend';
import { WELCOME_EVENT } from './Welcome';
import { REPORT_EVENT } from './ErrorReport';
import { CustomThemes } from './ThemeStudio';
import { setCustom, useCustomThemes } from '../lib/customThemes';

import { t as tr, LANGS, lang, setLang, type Lang } from '../lib/i18n';
const SECTIONS: { id: SettingsSection; label: string; icon: ReactNode }[] = [
  { id: 'appearance', label: tr('Görünüm'), icon: <Palette size={16} strokeWidth={1.6} /> },
  { id: 'accounts', label: tr('Hesaplar'), icon: <Link2 size={16} strokeWidth={1.6} /> },
  { id: 'saves', label: tr('Kayıt senkronu'), icon: <CloudUpload size={16} strokeWidth={1.6} /> },
  { id: 'startup', label: tr('Açılış ve arka plan'), icon: <Volume2 size={16} strokeWidth={1.6} /> },
  { id: 'library', label: tr('Kütüphane'), icon: <LayoutGrid size={16} strokeWidth={1.6} /> },
  { id: 'data', label: tr('Veri ve gizlilik'), icon: <Database size={16} strokeWidth={1.6} /> },
  { id: 'about', label: tr('Hakkında'), icon: <Info size={16} strokeWidth={1.6} /> },
];

/** colours for the little window drawn on each theme card */
const PREVIEW: Record<ThemeId, { ground: string; surface: string; raised: string; text: string; accent: string; bg?: string; radius?: number; edge?: string }> = {
  graphite: { ground: '#141414', surface: '#1a1a1a', raised: '#2a2a2a', text: '#ecebe8', accent: '#a9bdd1' },
  linen: { ground: '#efeeeb', surface: '#fbfbfa', raised: '#e6e4e0', text: '#1b1a18', accent: '#3a6585' },
  sorbet: { ground: '#f6f0fb', surface: 'rgba(255,253,255,0.86)', raised: '#efe4f8', text: '#2d2438', accent: '#a26ad0', radius: 9,
    bg: tr('radial-gradient(60% 60% at 0% 0%, #ffd9e6, transparent 70%), radial-gradient(60% 60% at 100% 0%, #d8ecff, transparent 70%), radial-gradient(70% 60% at 70% 100%, #d6f5e6, transparent 70%), #f6f0fb') },
  abyss: { ground: '#031018', surface: 'rgba(6,24,33,0.88)', raised: '#113543', text: '#e0f3f4', accent: '#4fe0c6',
    bg: 'radial-gradient(60% 50% at 20% 15%, rgba(40,140,160,0.55), transparent 70%), radial-gradient(60% 50% at 85% 40%, rgba(30,80,160,0.5), transparent 70%), #031018' },
  ember: { ground: '#130e0b', surface: '#1a1410', raised: '#2f241c', text: '#f6eadf', accent: '#ff9c52',
    bg: 'radial-gradient(90% 60% at 50% 115%, rgba(255,120,40,0.4), transparent 70%), #130e0b' },
  aero: { ground: '#3aa0ea', surface: 'rgba(255,255,255,0.78)', raised: '#bfe3fb', text: '#0b4f8a', accent: '#62c62c', radius: 7, edge: '#ffffff',
    bg: 'radial-gradient(60% 40% at 20% 110%, #7fd44f, transparent 70%), radial-gradient(40% 40% at 90% 0%, rgba(255,255,255,0.9), transparent 70%), linear-gradient(180deg, #1679d4, #8fd0f6)' },
  phosphor: { ground: '#030604', surface: '#041008', raised: '#113019', text: '#39ff7a', accent: '#39ff7a', radius: 3, edge: '#1f5a33',
    bg: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.3) 0 1px, transparent 1px 3px), radial-gradient(circle, #0a1a0e, #030604)' },
  pixel: { ground: '#0f0f1b', surface: '#1a1c2c', raised: '#333c57', text: '#f4f4f4', accent: '#ffcd75', radius: 0, edge: '#000000' },
  blueprint: { ground: '#0b3563', surface: '#0f4377', raised: '#1a5f9f', text: '#f2f7ff', accent: '#ffe07a', radius: 0, edge: '#c4d8ee', bg: 'linear-gradient(rgba(255,255,255,.14) 1px, transparent 1px) 0 0 / 8px 8px, linear-gradient(90deg, rgba(255,255,255,.14) 1px, transparent 1px) 0 0 / 8px 8px, #0b3563' },
  notebook: { ground: '#c9b48f', surface: '#fdfbf3', raised: '#f4eedd', text: '#1f2a44', accent: '#2f5fd0', radius: 3 },
  classic: { ground: '#008080', surface: '#c0c0c0', raised: '#ffffff', text: '#000080', accent: '#000080', radius: 0, edge: '#808080' },
  deco: { ground: '#0a0a0c', surface: '#111114', raised: '#242226', text: '#f1e8d4', accent: '#d4af37', radius: 0, edge: '#8a6d22' },
  sumi: { ground: '#e6dcc8', surface: '#f7f2e7', raised: '#efe7d6', text: '#1c1a17', accent: '#b8321f', radius: 4, edge: '#cdbfa3',
    bg: 'radial-gradient(55% 45% at 88% 8%, rgba(28,26,23,0.16), transparent 70%), #e6dcc8' },
  synth: { ground: '#0d0221', surface: 'rgba(16,4,38,0.92)', raised: '#2c1263', text: '#f6ecff', accent: '#ff2a8a', radius: 6, edge: '#4a2490',
    bg: 'radial-gradient(22% 30% at 50% 70%, #ffb347, #ff2a8a 70%, transparent 72%), linear-gradient(180deg, #0d0221 0%, #3a0a5e 68%, #0d0221 68.5%), #0d0221' },
  riso: { ground: '#efe8da', surface: '#fbf8f1', raised: '#ff48b0', text: '#1f2a5c', accent: '#ff48b0', radius: 2, edge: '#1f2a5c',
    bg: 'radial-gradient(circle, rgba(255,72,176,0.6) 1.2px, transparent 1.6px) 0 0 / 7px 7px, #efe8da' },
  comic: { ground: '#ffd23f', surface: '#fffdf6', raised: '#fff3c4', text: '#111111', accent: '#e63946', radius: 4, edge: '#111111',
    bg: 'radial-gradient(circle, #f77f00 1.4px, transparent 1.8px) 0 0 / 8px 8px, #ffd23f' },
  atlas: { ground: '#0f170f', surface: '#142016', raised: '#263a28', text: '#ebe6cf', accent: '#f2a541', radius: 5, edge: '#34503a',
    bg: 'repeating-radial-gradient(circle at 30% 35%, transparent 0 9px, rgba(183,211,154,0.18) 9px 10px), #0f170f' },
};


function Choice<T extends string>({ label, hint, value, options, onChange }: { label: string; hint?: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="set-row">
      <span className="set-text">
        <span className="set-label">{label}</span>
        {hint && <span className="set-hint">{hint}</span>}
      </span>
      <div className="segmented segmented-text" role="group" aria-label={label}>
        {options.map((o) => <button key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>)}
      </div>
    </div>
  );
}

export function SettingsPanel() {
  const { settings, openSettings, closeSettings, demo } = useStore();
  const section = settings ?? 'appearance';
  return (
    <Modal open={settings !== null} onClose={closeSettings} label={tr('Ayarlar')} size="xl" bare className="settings">
      <nav className="settings-nav" aria-label={tr('Ayar bölümleri')}>
        <div className="settings-brand"><Mark size={20} /> {tr('Ayarlar')}</div>
        {SECTIONS.map((s) => (
          <button key={s.id} className={`nav-item ${section === s.id ? 'is-active' : ''}`} aria-current={section === s.id ? 'page' : undefined} onClick={() => openSettings(s.id)}>
            <span className="nav-icon">{s.icon}</span><span className="nav-label">{s.label}</span>
          </button>
        ))}
      </nav>
      <div className="settings-body">
        <div className="settings-head">
          <h2 className="modal-title">{SECTIONS.find((s) => s.id === section)!.label}</h2>
          <button className="icon-btn modal-close" data-close aria-label={tr('Kapat')} onClick={closeSettings}><X size={16} strokeWidth={1.7} /></button>
        </div>
        <div className="settings-content" key={section}>
          {section === 'appearance' && <Appearance />}
          {section === 'accounts' && <AccountsPanel />}
          {section === 'saves' && (demo ? <p className="muted">{tr('Kayıt senkronu masaüstü uygulamasında çalışır.')}</p> : <SaveSync bare />)}
          {section === 'startup' && <Startup />}
          {section === 'library' && <LibraryPrefs />}
          {section === 'data' && <DataPrefs />}
          {section === 'about' && <About />}
        </div>
      </div>
    </Modal>
  );
}

function Appearance() {
  const { theme: base, setTheme, prefs, setPref, themeAuto, setThemeAuto } = useStore();
  const { active } = useCustomThemes();
  const theme = active ? null : base;
  return (
    <div className="settings-stack">
      {[false, true].map((special) => (
      <div key={String(special)} className="theme-set">
      {special && <div className="shop-section-head"><span className="sub-label">{tr('Özel temalar')}</span></div>}
      <div className={`theme-grid ${special ? 'theme-grid-special' : ''}`} role="radiogroup" aria-label={special ? tr('Özel temalar') : tr('Tema')}>
        {THEMES.filter((t) => !!t.special === special).map((t, i) => {
          const p = PREVIEW[t.id];
          return (
            <button key={t.id} role="radio" aria-checked={theme === t.id} className={`theme-card ${theme === t.id ? 'is-on' : ''}`}
              onClick={() => {
                setCustom(null);
                setTheme(t.id);
                if (themeAuto) setThemeAuto({ ...themeAuto, [isLightTheme(t.id) ? 'light' : 'dark']: t.id });
              }} style={{ '--i': i } as CSSProperties}>
              {themeAuto && (themeAuto.light === t.id || themeAuto.dark === t.id) && (
                <span className="theme-slot">{themeAuto.light === t.id ? <Sun size={12} strokeWidth={2} /> : <Moon size={12} strokeWidth={2} />}{themeAuto.light === t.id ? tr('Gündüz') : tr('Gece')}</span>
              )}
              <span className={`theme-mini theme-mini-${t.id}`} style={{ background: p.bg ?? p.ground }} aria-hidden="true">
                <span className="theme-mini-side">
                  <span style={{ background: p.text, opacity: 0.8, width: '60%' }} />
                  <span style={{ background: p.raised }} />
                  <span style={{ background: p.text, opacity: 0.35 }} />
                  <span style={{ background: p.text, opacity: 0.35, width: '70%' }} />
                </span>
                <span className="theme-mini-sheet" style={{ background: p.surface, borderRadius: p.radius, boxShadow: p.edge ? `0 0 0 1px ${p.edge}` : undefined }}>
                  <span className="theme-mini-title" style={{ background: p.text }} />
                  <span className="theme-mini-tiles">
                    {[0, 1, 2, 3].map((k) => <span key={k} style={{ background: k === 1 ? p.accent : p.raised }} />)}
                  </span>
                </span>
              </span>
              <span className="theme-card-foot">
                <span><span className="theme-card-name">{t.name}</span><span className="theme-card-note">{t.note}</span></span>
                {theme === t.id && <Check size={16} strokeWidth={2} />}
              </span>
            </button>
          );
        })}
      </div>
      </div>
      ))}
      <CustomThemes />
      <div className="set-group">
        <Toggle label={tr('Windows’un açık/koyu moduna uy')}
          hint={themeAuto ? tr('Gündüz {0}, gece {1}. Bir temaya tıklamak kendi tarafını değiştirir.', THEMES.find((t) => t.id === themeAuto.light)?.name ?? '', THEMES.find((t) => t.id === themeAuto.dark)?.name ?? '') : tr('Bir açık bir koyu tema seç, Windows değiştikçe kendiliğinden geçsin')}
          on={!!themeAuto}
          onChange={(v) => {
            if (!v) { setThemeAuto(null); return; }
            setCustom(null);
            const cur = base;
            setThemeAuto({ light: isLightTheme(cur) ? cur : 'linen', dark: isLightTheme(cur) ? 'graphite' : cur });
          }} />
        <Choice<Lang> label={tr('Dil')} value={lang} options={LANGS.map((l) => ({ id: l.id, label: l.name }))} onChange={(v) => { if (v !== lang) void setLang(v, 'settings:appearance'); }} />
        <Choice label={tr('Animasyonlar')} value={prefs.motion}
          options={[{ id: 'full', label: tr('Tam') }, { id: 'reduced', label: tr('Az') }]} onChange={(v) => setPref('motion', v)} />
      </div>
    </div>
  );
}

/** tray, start with Windows, notifications (desktop only) */
function Background() {
  const { demo, notify } = useStore();
  const [p, setP] = useState<ShellPrefs | null>(null);
  useEffect(() => { if (!demo) api.shellPrefs().then(setP).catch(() => {}); }, [demo]);
  if (demo || !p) return null;
  const set = (k: keyof ShellPrefs, v: boolean) => {
    setP({ ...p, [k]: v });
    api.shellSet(k, v).catch((e) => { setP(p); notify(String(e)); });
  };
  return (
    <div className="set-group">
      <Toggle label={tr('Windows açılınca başlat')} hint={tr('Süreler ve istek listesi hep takip edilir')} on={p.autostart} onChange={(v) => set('autostart', v)} />
      {p.autostart && <Toggle label={tr('Açılışta pencereyi gösterme')} hint={tr('Saatin yanındaki simgede sessizce başlar')} on={p.startHidden} onChange={(v) => set('startHidden', v)} />}
      <Toggle label={tr('Kapatınca tepside çalışsın')} hint={p.closeToTray ? tr('Pencereyi kapatmak Tessera’yı kapatmaz; çıkmak için tepsi simgesine sağ tıkla') : tr('Pencereyi kapatmak Tessera’yı kapatır')} on={p.closeToTray} onChange={(v) => set('closeToTray', v)} />
      <Toggle label={tr('İstek listesi bildirimleri')} hint={tr('İndirime giren ya da çıkan oyunlar için Windows bildirimi')} on={p.notifyWishlist} onChange={(v) => set('notifyWishlist', v)} />
      <Toggle label={tr('Ucuzlayan oyun bildirimleri')} hint={tr('Mağaza’da istek listene eklediğin bir oyun ucuzlayınca')} on={p.notifyTracked} onChange={(v) => set('notifyTracked', v)} />
      <Toggle label={tr('Ücretsiz oyun bildirimleri')} hint={tr('Epic ve Steam bir oyunu bedavaya verince')} on={p.notifyFree} onChange={(v) => set('notifyFree', v)} />
      <Toggle label={tr('Oturum bildirimleri')} hint={tr('Pencere kapalıyken biten oyun oturumları için')} on={p.notifySessions} onChange={(v) => set('notifySessions', v)} />
    </div>
  );
}

function Startup() {
  const { prefs, setPref, replaySplash, closeSettings } = useStore();
  return (
    <div className="settings-stack">
      <Background />
      <div className="set-group">
        <Toggle label={tr('Açılış animasyonu')} on={prefs.startupAnim} onChange={(v) => setPref('startupAnim', v)} />
        <Toggle label={tr('Açılış sesi')} on={prefs.startupSound} onChange={(v) => setPref('startupSound', v)} />
        <div className="set-row">
          <span className="set-text"><span className="set-label">{tr('Ses seviyesi')}</span></span>
          <input type="range" className="range" min={0} max={1} step={0.05} value={prefs.volume} disabled={!prefs.startupSound}
            aria-label={tr('Açılış sesi seviyesi')} onChange={(e) => setPref('volume', Number(e.target.value))}
            style={{ '--v': `${prefs.volume * 100}%` } as CSSProperties} />
        </div>
      </div>
      <button className="btn" onClick={() => { closeSettings(); window.setTimeout(replaySplash, 240); }}><Play size={15} strokeWidth={1.8} /> {tr('Açılışı şimdi oynat')}</button>
    </div>
  );
}

function LibraryPrefs() {
  const { prefs, setPref, trackAll, setTrackAll, demo, setBig, closeSettings } = useStore();
  return (
    <div className="settings-stack">
      <div className="set-group">
        <Choice label={tr('Varsayılan görünüm')} value={prefs.defaultView} options={[{ id: 'grid', label: tr('Kapaklar') }, { id: 'list', label: tr('Liste') }]} onChange={(v) => setPref('defaultView', v)} />
        <Choice label={tr('Kapak boyutu')} value={prefs.coverSize} options={[{ id: 's', label: tr('Küçük') }, { id: 'm', label: tr('Orta') }, { id: 'l', label: tr('Büyük') }]} onChange={(v) => setPref('coverSize', v)} />
        <Toggle label={tr('Yüklü olmayanları soluk göster')} on={prefs.dimRemote} onChange={(v) => setPref('dimRemote', v)} />
      </div>
      <div className="set-group">
        <Toggle label={tr('Aynı oyunun kopyalarını birleştir')} hint={tr('Bir oyun birden çok mağazada varsa tek kartta görünür, süreler toplanır')} on={prefs.mergeCopies} onChange={(v) => setPref('mergeCopies', v)} />
        <Toggle label={tr('Süreyi her zaman say')} hint={trackAll ? tr('Steam ya da kısayoldan açtıkların da sayılır') : tr('Yalnızca Tessera’dan açtıkların sayılır')} on={trackAll} onChange={setTrackAll} />
        {demo && <div className="set-row"><span className="set-hint">{tr('Masaüstü uygulamasında çalışır.')}</span></div>}
      </div>
      <div className="set-group">
        <Toggle label={tr('Kumandada Start ya da Xbox/PS tuşu geniş ekranı sorsun')} hint={tr('Geniş ekran, televizyonda kumandayla gezmek için. Klavyede F11 ile de açılır.')} on={prefs.padOpensBig} onChange={(v) => setPref('padOpensBig', v)} />
        <div className="set-row"><button className="btn btn-sm" onClick={() => { closeSettings(); setBig(true); }}>{tr('Geniş ekranı aç')}</button></div>
      </div>
    </div>
  );
}

function DataPrefs() {
  const { backupExtra, applyBackupExtra, refresh, notify, demo, prefs, setPref } = useStore();
  const [busy, setBusy] = useState(false);
  const [pn, setPn] = useState(false);
  const stamp = new Date().toISOString().slice(0, 10);

  const doExport = async () => {
    const path = await saveDialog({ defaultPath: tr('Tessera yedeği {0}.json', stamp), filters: [{ name: tr('Tessera yedeği'), extensions: ['json'] }] });
    if (!path) return;
    setBusy(true);
    try { notify(tr('{0} oyun yedeklendi', await api.exportLibrary(path, backupExtra()))); } catch (err) { notify(String(err)); }
    setBusy(false);
  };
  const doImport = async () => {
    const path = await openDialog({ multiple: false, filters: [{ name: tr('Tessera yedeği'), extensions: ['json'] }] });
    if (!path || Array.isArray(path)) return;
    setBusy(true);
    try {
      const r = await api.importLibrary(path);
      applyBackupExtra(r.extra);
      await refresh();
      notify(r.missing
        ? tr('{0} oyun geri yüklendi · {1} oyun bu kütüphanede yok, hesabını bağlayınca gelir', r.matched, r.missing)
        : tr('{0} oyun geri yüklendi', r.matched));
    } catch (err) { notify(String(err)); }
    setBusy(false);
  };

  return (
    <div className="settings-stack">
      <div className="set-group">
        <div className="set-row">
          <span className="set-text"><span className="set-label">{tr('Yedek')}</span><span className="set-hint">{tr('Notlar, puanlar, incelemeler, etiketler, koleksiyonlar ve oyun süreleri')}</span></span>
          <span className="set-actions">
            <button className="btn btn-sm" onClick={doImport} disabled={busy || demo}><Download size={14} strokeWidth={1.8} /> {tr('İçe aktar')}</button>
            <button className="btn btn-sm" onClick={doExport} disabled={busy || demo}><Upload size={14} strokeWidth={1.8} /> {tr('Dışa aktar')}</button>
          </span>
        </div>
      </div>
      <div className="set-group">
        <div className="set-row">
          <span className="set-text"><span className="set-label">{tr('Playnite')}</span><span className="set-hint">{tr('Süreler, kategoriler, favoriler, puanlar, notlar ve durumlar')}</span></span>
          <span className="set-actions"><button className="btn btn-sm" onClick={() => setPn(true)} disabled={busy || demo}><Download size={14} strokeWidth={1.8} /> {tr('Aktar')}</button></span>
        </div>
      </div>
      <PlayniteImport open={pn} onClose={() => setPn(false)} />
      <DailyCopies />
      <div className="set-group">
        <div className="set-row"><span className="set-text"><span className="set-label">{tr('Veritabanı')}</span><span className="set-hint">{isDesktop ? tr('%APPDATA%\\app.tessera.desktop\\tessera.db') : tr('Örnek veri')}</span></span></div>
        <div className="set-row"><span className="set-text"><span className="set-label">{tr('Anahtarlar')}</span><span className="set-hint">{tr('Windows Kimlik Bilgisi Yöneticisi')}</span></span></div>
      </div>
      <div className="set-group">
        <Toggle label={tr('Hata olunca bildirmeyi öner')} hint={tr('Rapor kendiliğinden gönderilmez; önce sen görürsün')} on={prefs.offerReports} onChange={(v) => setPref('offerReports', v)} />
      </div>
    </div>
  );
}

const DAY = 86_400;

function DailyCopies() {
  const { demo, notify } = useStore();
  const [list, setList] = useState<Snapshot[] | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => {
    if (demo) {
      const now = Math.floor(Date.now() / 1000);
      setList([0, 1, 2].map((d) => ({ file: "tessera-" + (now - d * DAY - 3600) + ".db", at: now - d * DAY - 3600, bytes: 5_900_000 - d * 40_000, games: 31 })));
      return;
    }
    api.snapshotList().then(setList).catch(() => setList([]));
  };
  useEffect(load, [demo]); // eslint-disable-line react-hooks/exhaustive-deps
  const when = (at: number) => new Date(at * 1000).toLocaleString(lang === 'en' ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long', weekday: 'long', hour: '2-digit', minute: '2-digit' });
  const size = (b: number) => tr('{0} MB', (b / 1_048_576).toFixed(1));
  const takeNow = async () => {
    if (demo) { notify(tr('Örnek veride yedek alınmaz')); return; }
    setBusy(true);
    try { await api.snapshotTake(); notify(tr('Yedek alındı')); load(); } catch (err) { notify(String(err)); }
    setBusy(false);
  };
  const restore = async (file: string) => {
    if (demo) { notify(tr('Örnek veride yedeğe dönülmez')); setArmed(null); return; }
    setBusy(true);
    try { await api.snapshotRestore(file); } catch (err) { notify(String(err)); setBusy(false); }
  };
  return (
    <div className="set-group">
      <div className="set-row">
        <span className="set-text"><span className="set-label">{tr('Günlük yedekler')}</span><span className="set-hint">{tr('Her gün kendiliğinden alınır, son 7 gün saklanır')}</span></span>
        <span className="set-actions"><button className="btn btn-sm" onClick={takeNow} disabled={busy}>{tr('Şimdi yedekle')}</button></span>
      </div>
      {list?.length === 0 && <div className="set-row"><span className="set-hint">{tr('Henüz yedek yok; ilki birkaç dakika içinde alınır.')}</span></div>}
      {list?.map((s) => (
        <div className="set-row snap-row" key={s.file}>
          <span className="set-text">
            <span className="set-label">{when(s.at)}</span>
            <span className="set-hint">{s.games != null ? tr('{0} oyun', s.games) + ' · ' : ''}{size(s.bytes)}</span>
          </span>
          <span className="set-actions">
            {armed === s.file ? (
              <>
                <span className="snap-warn">{tr('Tessera yeniden başlar')}</span>
                <button className="btn btn-sm btn-ghost" onClick={() => setArmed(null)} disabled={busy}>{tr('Vazgeç')}</button>
                <button className="btn btn-sm btn-accent" onClick={() => restore(s.file)} disabled={busy}>{tr('Bu güne dön')}</button>
              </>
            ) : (
              <button className="btn btn-sm" onClick={() => setArmed(s.file)} disabled={busy}>{tr('Geri dön')}</button>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

function About() {
  const { demo, notify, closeSettings } = useStore();
  const [u, setU] = useState<{ configured: boolean; current: string; available?: boolean; version?: string; notes?: string | null } | null>(null);
  const [busy, setBusy] = useState<'check' | 'install' | null>(null);
  const check = () => {
    setBusy('check');
    api.updateCheck().then(setU).catch((e) => notify(String(e))).finally(() => setBusy(null));
  };
  useEffect(() => { if (!demo) check(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [demo]);
  const install = () => {
    setBusy('install');
    api.updateInstall().catch((e) => { notify(String(e)); setBusy(null); });
  };
  return (
    <div className="settings-stack about">
      <div className="about-mark"><Mark size={44} /></div>
      <p className="about-name">{tr('Tessera')} <span className="muted">{u?.current ?? '0.1.0'}</span></p>
      {!demo && u && (
        <div className="set-group">
          <div className="set-row">
            <span className="set-text">
              <span className="set-label">{tr('Güncellemeler')}</span>
              <span className="set-hint">
                {!u.configured ? tr('Güncelleme adresi henüz ayarlanmadı.')
                  : u.available ? tr('Tessera {0} hazır.{1}', u.version, u.notes ? ` ${u.notes}` : '')
                    : tr('Tessera güncel.')}
              </span>
            </span>
            {u.configured && (u.available ? (
              <button className="btn btn-accent btn-sm" onClick={install} disabled={busy != null}>{busy === 'install' ? tr('İndiriliyor…') : tr('Güncelle ve yeniden başlat')}</button>
            ) : (
              <button className="btn btn-sm" onClick={check} disabled={busy != null}>{busy === 'check' ? tr('Bakılıyor…') : tr('Denetle')}</button>
            ))}
          </div>
        </div>
      )}
      <div className="about-acts">
        <button className="btn btn-sm" onClick={() => { closeSettings(); window.setTimeout(() => window.dispatchEvent(new Event(WELCOME_EVENT)), 240); }}>{tr('Hoş geldin rehberi')}</button>
        <button className="btn btn-sm" onClick={() => { closeSettings(); window.setTimeout(() => window.dispatchEvent(new Event(REPORT_EVENT)), 240); }}><Bug size={14} strokeWidth={1.8} /> {tr('Hata bildir')}</button>
      </div>
    </div>
  );
}
