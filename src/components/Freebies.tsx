// Games given away for keeps right now (Epic's weekly ones, Steam's 100% off),
// and the next Epic one. The Rust side looks every six hours and notifies.
import { useEffect, useState, type CSSProperties } from 'react';
import { listen } from '@tauri-apps/api/event';
import { Gift } from 'lucide-react';
import { useStore } from '../store';
import { api, isDesktop, type FreeGame } from '../lib/backend';
import { openStore } from './Stores';
import { monthShort } from '../lib/format';
import { t as tr } from '../lib/i18n';

const day = (s: number) => { const d = new Date(s * 1000); return `${d.getDate()} ${monthShort(d.getMonth())}`; };

// SAMPLE: the browser demo cannot reach the stores
const SAMPLE: FreeGame[] = [
  { key: 'epic:demo-a', title: 'Hollow Knight', store: 'epic', url: '', image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/367520/header.jpg', starts: null, ends: Math.floor(Date.now() / 1000) + 4 * 86400, soon: false },
  { key: 'steam:demo-b', title: 'Stardew Valley', store: 'steam', url: '', image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/413150/header.jpg', starts: null, ends: null, soon: false },
  { key: 'epic:demo-c', title: 'Celeste', store: 'epic', url: '', image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/504230/header.jpg', starts: Math.floor(Date.now() / 1000) + 4 * 86400, ends: Math.floor(Date.now() / 1000) + 11 * 86400, soon: true },
];

/** the list for the wide-screen mode */
export const freeData = async (demo: boolean): Promise<FreeGame[]> => (demo ? SAMPLE : (await api.freeGames()).items);
export const freeWhen = (g: FreeGame) => g.soon
  ? (g.starts ? tr('{0} tarihinde ücretsiz', day(g.starts)) : tr('Yakında ücretsiz'))
  : (g.ends ? tr('{0} tarihine kadar ücretsiz', day(g.ends)) : tr('Şu an ücretsiz'));

export function FreeShelf() {
  const { demo, notify } = useStore();
  const [items, setItems] = useState<FreeGame[] | null>(demo ? SAMPLE : null);
  useEffect(() => {
    if (!isDesktop) return;
    let live = true;
    api.freeGames().then((r) => live && setItems(r.items)).catch(() => live && setItems([]));
    const off = listen<{ items: FreeGame[] }>('free-games', ({ payload }) => { if (live && Array.isArray(payload?.items)) setItems(payload.items); });
    return () => { live = false; void off.then((f) => f()); };
  }, []);
  if (!items?.length) return null;
  const open = (g: FreeGame) => {
    if (!g.url) { notify(tr('{0}: mağaza sayfası masaüstü uygulamasında açılır', g.title)); return; }
    void openStore(g.url);
  };
  const list = [...items].sort((a, b) => Number(a.soon) - Number(b.soon));
  return (
    <section className="free-shelf" aria-label={tr('Şimdi ücretsiz')}>
      <div className="shop-section-head">
        <h2 className="sc-title"><Gift size={17} strokeWidth={1.9} /> {tr('Şimdi ücretsiz')}</h2>
      </div>
      <div className="free-row">
        {list.map((g, i) => (
          <button key={g.key} className={`free-card ${g.soon ? 'is-soon' : ''}`} style={{ '--i': i } as CSSProperties} onClick={() => open(g)} title={g.title}>
            <span className="free-art">
              {g.image ? <img src={g.image} alt="" loading="lazy" /> : <span className="free-none">{g.title}</span>}
              <span className={`free-store is-${g.store}`}>{g.store === 'epic' ? 'Epic' : 'Steam'}</span>
            </span>
            <span className="free-body">
              <span className="free-name">{g.title}</span>
              <span className="free-when">{freeWhen(g)}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
