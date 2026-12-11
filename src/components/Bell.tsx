// The bell beside the logo: wishlist sales and releases, wishlist games that got cheaper,
// games given away. A note stays until it is ticked off; while a sale or a free game is
// unread the bell stands out.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Bell, BellRing, Check, CheckCheck, Gift, Rocket, Tag, TrendingDown, Trash2 } from 'lucide-react';
import { useStore } from '../store';
import type { Note } from '../lib/backend';
import { openStore, ShopMark } from './Stores';
import { money } from '../lib/money';
import { ago, pct, shortDate } from '../lib/format';
import { t } from '../lib/i18n';

const STEAM_PAGE = (appid: number) => `https://store.steampowered.com/app/${appid}`;
const loud = (n: Note) => !n.read && (n.kind === 'sale' || n.kind === 'free' || n.kind === 'cheaper');

/** a price from a note: wishlist prices come in cents */
const noteMoney = (n: Note, v: number | null | undefined) => (v == null ? null : money(n.data.cents ? v / 100 : v, n.data.currency ?? 'USD'));

function What({ n }: { n: Note }) {
  const d = n.data;
  if (n.kind === 'sale') {
    const now = noteMoney(n, d.price);
    const was = noteMoney(n, d.original);
    return (
      <>
        <span className="bell-what is-sale"><Tag size={12} strokeWidth={2} /> {t('{0} indirimde', pct(d.discount ?? 0))}</span>
        <span className="bell-price">
          {now && <b className="num">{now}</b>}
          {was && d.discount ? <s className="num">{was}</s> : null}
          {d.ends ? <span className="muted">{t('{0} tarihine kadar', shortDate(new Date(d.ends * 1000)))}</span> : null}
        </span>
      </>
    );
  }
  if (n.kind === 'cheaper') {
    const now = noteMoney(n, d.price);
    return (
      <>
        <span className="bell-what is-sale"><TrendingDown size={12} strokeWidth={2} /> {d.target != null && d.price != null && d.price <= d.target + 0.001 ? t('Beklediğin fiyata indi') : t('Ucuzladı')}</span>
        <span className="bell-price">
          {d.shopId != null && d.shop && <ShopMark id={d.shopId} name={d.shop} size={12} />}
          {d.shop && <span>{d.shop}</span>}
          {now && <b className="num">{now}</b>}
          {d.discount ? <span className="muted num">−{pct(d.discount)}</span> : null}
        </span>
      </>
    );
  }
  if (n.kind === 'free') {
    return (
      <>
        <span className="bell-what is-free"><Gift size={12} strokeWidth={2} /> {t('Şimdi ücretsiz')}</span>
        <span className="bell-price">
          <span>{d.store === 'epic' ? 'Epic Games Store' : 'Steam'}</span>
          {d.ends ? <span className="muted">{t('{0} tarihine kadar', shortDate(new Date(d.ends * 1000)))}</span> : null}
        </span>
      </>
    );
  }
  return <span className="bell-what"><Rocket size={12} strokeWidth={2} /> {t('Çıktı')}</span>;
}

function Panel({ anchor, onClose }: { anchor: DOMRect; onClose: () => void }) {
  const { inbox, readNote, unreadNote, clearNotes, go, notify, demo } = useStore();
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  // beside the bell in a side menu, under it in a top bar; always inside the window
  useLayoutEffect(() => {
    const w = box.current?.offsetWidth ?? 380;
    const h = box.current?.offsetHeight ?? 400;
    const bar = !!document.querySelector(".app[data-nav='top']");
    const side = !bar && anchor.right + w + 12 < window.innerWidth && anchor.left < window.innerWidth / 3;
    const left = side ? anchor.right + 10 : Math.min(Math.max(8, anchor.right - w), window.innerWidth - w - 8);
    const top = side ? Math.min(anchor.top - 6, window.innerHeight - h - 8) : anchor.bottom + 8;
    setPos({ left, top: Math.max(8, top) });
  }, [anchor, inbox.length]);
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.bell')) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
  }, [onClose]);
  useEffect(() => { box.current?.querySelector<HTMLElement>('.bell-note, .bell-head button')?.focus(); }, []);

  const unread = inbox.filter((n) => !n.read).length;
  const anyRead = inbox.some((n) => n.read);
  const open = (n: Note) => {
    readNote(n.id);
    onClose();
    const d = n.data;
    if (n.kind === 'cheaper' && d.gid) { go({ name: 'shop', gid: d.gid }); return; }
    if (demo) { notify(t('{0}: mağaza sayfası masaüstü uygulamasında açılır', n.name)); return; }
    if (n.kind === 'free' && d.url) { void openStore(d.url); return; }
    if (d.appid) { void openStore(STEAM_PAGE(d.appid), d.appid); return; }
    go({ name: 'wishlist' });
  };

  return createPortal(
    <div ref={box} className="bell-panel" role="dialog" aria-label={t('Bildirimler')} style={pos}>
      <div className="bell-head">
        <h2>{t('Bildirimler')}</h2>
        <span className="bell-tools">
          {unread > 0 && <button className="btn btn-ghost btn-sm" onClick={() => readNote()}><CheckCheck size={14} strokeWidth={1.9} /> {t('Tümünü okundu say')}</button>}
          {anyRead && <button className="icon-btn" onClick={clearNotes} title={t('Okunanları temizle')} aria-label={t('Okunanları temizle')}><Trash2 size={14} strokeWidth={1.8} /></button>}
        </span>
      </div>
      {inbox.length === 0 ? <p className="bell-empty muted">{t('Bildirim yok')}</p> : (
        <ul className="bell-list">
          {inbox.map((n, i) => (
            <li key={n.id} className={`bell-item ${n.read ? 'is-read' : ''} is-${n.kind}`} style={{ '--i': Math.min(i, 10) } as CSSProperties}>
              <button className="bell-note" onClick={() => open(n)}>
                <span className="bell-art">{n.art ? <img src={n.art} alt="" loading="lazy" /> : <span>{n.name.slice(0, 1)}</span>}</span>
                <span className="bell-body">
                  <span className="bell-name" title={n.name}>{n.name}</span>
                  <What n={n} />
                  <span className="bell-when muted">{ago(new Date(n.at * 1000))}</span>
                </span>
              </button>
              <button className={`bell-tick ${n.read ? 'is-on' : ''}`} onClick={() => (n.read ? unreadNote(n.id) : readNote(n.id))}
                aria-pressed={n.read} aria-label={n.read ? t('Okunmadı say') : t('Okundu say')} title={n.read ? t('Okunmadı say') : t('Okundu say')}>
                <Check size={14} strokeWidth={2.4} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>,
    document.body,
  );
}

export function BellButton() {
  const { inbox, reloadInbox } = useStore();
  const btn = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const unread = inbox.filter((n) => !n.read).length;
  const hot = inbox.some(loud);
  const label = unread ? t('Bildirimler · {0} okunmamış', unread) : t('Bildirimler');
  return (
    <>
      <button ref={btn} className={`bell ${unread ? 'is-unread' : ''} ${hot ? 'is-hot' : ''}`} aria-label={label} title={label} aria-expanded={!!anchor}
        onClick={() => { if (!anchor) reloadInbox(); setAnchor((a) => (a ? null : btn.current?.getBoundingClientRect() ?? null)); }}>
        {hot ? <BellRing size={17} strokeWidth={1.9} /> : <Bell size={17} strokeWidth={1.7} />}
        {unread > 0 && <span className="bell-count num">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {anchor && <Panel anchor={anchor} onClose={() => { setAnchor(null); btn.current?.focus(); }} />}
    </>
  );
}
