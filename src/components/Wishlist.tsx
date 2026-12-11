// The Steam wishlist with prices, as a sale page: the best deal large on top, then
// what is on sale, what is out and what is coming, each card with its price tag on
// the art and the cheapest other store under it.
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { CalendarClock, ExternalLink, RefreshCw, Sparkles, Tag, X } from 'lucide-react';
import { useStore } from '../store';
import { api, type Tracked, type WishItem, type WishPrices } from '../lib/backend';
import { unfollow, useTracked } from './Track';
import { StoreTabs, trackedDeal } from './StoreTabs';
import { cheapest, money, openDeal, opensApp, samplePrices, ShopMark } from './Stores';
import { ago, shortDate, pct } from '../lib/format';
import { steamMoney, toShown } from '../lib/money';
import { t, locale } from '../lib/i18n';

type Sort = 'priority' | 'discount' | 'price' | 'release' | 'added';
type Show = 'all' | 'sale' | 'out' | 'soon';

const SORTS: { id: Sort; label: string }[] = [
  { id: 'priority', label: t('Listedeki sıra') },
  { id: 'discount', label: t('İndirim oranı') },
  { id: 'price', label: t('Fiyat') },
  { id: 'release', label: t('Çıkış tarihi') },
  { id: 'added', label: t('Eklenme') },
];

const storeUrl = (appid: number) => `https://store.steampowered.com/app/${appid}`;
export const heroArt = (appid: number) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/library_hero.jpg`;
/** the Steam app on the game's store page when Steam is installed, otherwise the page in the browser */
export const openSteam = (appid: number) => openDeal({ shopId: 61, url: storeUrl(appid) }, null, appid);

/** Steam sends placeholders such as text_tba for games without a date */
export function soonText(s: string | null) {
  if (!s || s === 'text_comingsoon' || (s.startsWith('text_') && s !== 'text_tba')) return t('Yakında');
  if (s === 'text_tba') return t('Duyurulacak');
  return s;
}

const onSale = (w: WishItem) => w.discount > 0;
const isOut = (w: WishItem) => !w.comingSoon;

function sorted(list: WishItem[], sort: Sort) {
  const v = [...list];
  if (sort === 'discount') v.sort((a, b) => b.discount - a.discount || a.priority - b.priority);
  if (sort === 'price') v.sort((a, b) => (a.free ? 0 : a.price ?? Infinity) - (b.free ? 0 : b.price ?? Infinity));
  if (sort === 'release') v.sort((a, b) => (b.release ?? 0) - (a.release ?? 0));
  if (sort === 'added') v.sort((a, b) => b.added - a.added);
  if (sort === 'priority') v.sort((a, b) => a.priority - b.priority);
  return v;
}

/** the price tag drawn on the art, like a store's sale capsule */
export function PriceTag({ w, big = false }: { w: WishItem; big?: boolean }) {
  if (w.comingSoon) return <span className={`wl-tag is-soon ${big ? 'is-big' : ''}`}><CalendarClock size={big ? 15 : 13} strokeWidth={2} /> {soonText(w.comingSoonText)}</span>;
  if (w.free) return <span className={`wl-tag ${big ? 'is-big' : ''}`}><b>{t('Ücretsiz')}</b></span>;
  if (w.price == null) return <span className={`wl-tag is-none ${big ? 'is-big' : ''}`}>{t('Satışta değil')}</span>;
  return (
    <span className={`wl-tag ${onSale(w) ? 'is-sale' : ''} ${big ? 'is-big' : ''}`}>
      {onSale(w) && <span className="wl-cut num">−{pct(w.discount)}</span>}
      <span className="wl-amount">
        {onSale(w) && w.original != null && <s className="num">{steamMoney(w.original, w.currency, w.formattedOriginal)}</s>}
        <b className="num">{steamMoney(w.price, w.currency, w.formatted)}</b>
      </span>
    </span>
  );
}

/** the cheapest store when it is not Steam */
function Elsewhere({ w, prices }: { w: WishItem; prices: WishPrices | null }) {
  const p = prices?.items[String(w.appid)];
  const best = p && cheapest(p.deals);
  if (!p || !best || !prices) return null;
  if (best.shopId === 61) return <span className="wl-else is-steam"><ShopMark id={61} name="Steam" size={12} /> {t('En ucuzu Steam')}</span>;
  const app = opensApp(best.shopId, prices.apps);
  return (
    <button className="wl-else" onClick={(e) => { e.stopPropagation(); void openDeal(best, p.gid, null); }} title={app ? t('{0} uygulamasında aç', best.shop) : t('{0} sayfasını tarayıcıda aç', best.shop)}>
      <ShopMark id={best.shopId} name={best.shop} size={12} />
      <span>{best.shop}</span>
      <b className="num">{money(best.price, best.currency)}</b>
      {best.cut > 0 && <span className="num wl-else-cut">−{pct(best.cut)}</span>}
    </button>
  );
}

export function facts(w: WishItem) {
  const out: string[] = [];
  if (w.userScore != null && w.userScore > 0 && (w.reviewCount ?? 0) > 0) out.push(t('%{0} olumlu', w.userScore));
  if (!w.comingSoon && w.release) out.push(String(new Date(w.release * 1000).getFullYear()));
  if (w.lowest != null && w.price != null && w.lowest < w.price) out.push(t('en düşük {0}', steamMoney(w.lowest, w.currency, w.lowestFormatted)));
  return out;
}

function Card({ w, i, prices }: { w: WishItem; i: number; prices: WishPrices | null }) {
  const f = facts(w);
  return (
    <article className={`wl-card ${onSale(w) ? 'is-sale' : ''}`} style={{ '--i': Math.min(i, 14) } as CSSProperties} onClick={() => openSteam(w.appid)}
      tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') openSteam(w.appid); }} aria-label={t('{0} mağaza sayfası', w.name)}>
      <span className="wl-art">
        {w.header ? <img src={w.header} alt="" loading="lazy" /> : <span className="wl-art-none">{w.name}</span>}
        <PriceTag w={w} />
      </span>
      <span className="wl-body">
        <span className="wl-name" title={w.name}>{w.name}</span>
        <span className="wl-facts">
          {w.stale && <span title={t('Steam bu kez bilgi vermedi, son görülen fiyat ·')}>⟲</span>}
          {onSale(w) && w.discountEnds ? <span className="wl-ends">{t('{0} tarihine kadar', shortDate(new Date(w.discountEnds * 1000)))}</span> : null}
          {f.map((x) => <span key={x}>{x}</span>)}
        </span>
        <Elsewhere w={w} prices={prices} />
      </span>
    </article>
  );
}

/** the best deal of the list (or the first wish), large */
function Spotlight({ w, prices }: { w: WishItem; prices: WishPrices | null }) {
  const [src, setSrc] = useState(heroArt(w.appid));
  useEffect(() => setSrc(heroArt(w.appid)), [w.appid]);
  return (
    <article className="nw-feature wl-spot" onClick={() => openSteam(w.appid)}>
      <img className="nw-feature-img" src={src} alt="" onError={() => setSrc(w.header ?? '')} />
      <div className="nw-feature-shade" />
      <div className="nw-feature-body">
        <span className="nw-badge">{onSale(w) ? <><Tag size={12} strokeWidth={2} /> {t('İstek listendeki en iyi fırsat')}</> : <><Sparkles size={12} strokeWidth={2} /> {t('Listenin başında')}</>}</span>
        <h2 className="nw-feature-title">{w.name}</h2>
        <PriceTag w={w} big />
        <span className="wl-spot-facts">
          {onSale(w) && w.discountEnds ? <span>{t('İndirim {0} tarihine kadar', shortDate(new Date(w.discountEnds * 1000)))}</span> : null}
          {facts(w).map((x) => <span key={x}>{x}</span>)}
        </span>
        <span className="nw-actions">
          <button className="btn btn-accent" onClick={(e) => { e.stopPropagation(); openSteam(w.appid); }}><ExternalLink size={14} strokeWidth={1.8} /> {t('Mağazada aç')}</button>
          <Elsewhere w={w} prices={prices} />
        </span>
      </div>
    </article>
  );
}

/** a game added in Tessera, drawn like a wishlist card; its page shows every store */
function TrackCard({ x, i }: { x: Tracked; i: number }) {
  const { go, notify } = useStore();
  const deal = trackedDeal(x);
  const cut = x.cut ?? 0;
  const hit = x.target != null && x.price != null && x.price <= x.target + 0.001;
  const open = () => go({ name: 'shop', gid: x.gid });
  return (
    <article className={`wl-card ${deal ? 'is-sale' : ''}`} style={{ '--i': Math.min(i, 14) } as CSSProperties} onClick={open}
      tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') open(); }} aria-label={t('{0} fiyatları', x.title)}>
      <span className="wl-art">
        {x.art ? <img src={x.art} alt="" loading="lazy" /> : <span className="wl-art-none">{x.title}</span>}
        {x.price != null ? (
          <span className={`wl-tag ${cut > 0 ? 'is-sale' : ''}`}>
            {cut > 0 && <span className="wl-cut num">−{pct(cut)}</span>}
            <span className="wl-amount">
              {cut > 0 && x.regular != null && <s className="num">{money(x.regular, x.currency ?? 'USD')}</s>}
              <b className="num">{money(x.price, x.currency ?? 'USD')}</b>
            </span>
          </span>
        ) : <span className="wl-tag is-none">{t('Satışta değil')}</span>}
      </span>
      <span className="wl-body">
        <span className="wl-name" title={x.title}>{x.title}</span>
        <span className="wl-facts">
          {x.base != null && x.price != null && x.price < x.base - 0.001 && <span className="wl-down">{t('eklediğinden {0} ucuz', pct(Math.round((1 - x.price / x.base) * 100)))}</span>}
          {x.target != null && <span className={hit ? 'wl-down' : ''}>{t('hedef {0}', money(x.target, x.currency ?? 'USD'))}</span>}
        </span>
        <span className="wl-foot">
          {x.shopId != null && x.shop ? <span className="wl-else is-steam"><ShopMark id={x.shopId} name={x.shop} size={12} /> {t('En ucuz: {0}', x.shop)}</span> : <span />}
          <button className="icon-btn wl-x" onClick={(e) => { e.stopPropagation(); unfollow(x.gid).then(() => notify(t('İstek listesinden çıkarıldı'))).catch((er) => notify(String(er))); }}
            aria-label={t('{0} oyununu istek listesinden çıkar', x.title)} title={t('İstek listesinden çıkar')}><X size={14} strokeWidth={1.8} /></button>
        </span>
      </span>
    </article>
  );
}

/** one game on the list: from the Steam wishlist or added in Tessera */
type Entry = { kind: 'steam'; w: WishItem } | { kind: 'tessera'; x: Tracked };
const entrySale = (e: Entry) => (e.kind === 'steam' ? onSale(e.w) : trackedDeal(e.x));
const entrySoon = (e: Entry) => e.kind === 'steam' && e.w.comingSoon;
const entryOut = (e: Entry) => !entrySoon(e);
const entryCut = (e: Entry) => (e.kind === 'steam' ? e.w.discount : e.x.cut ?? 0);
/** a price to compare across both kinds, in the shown money */
const entryPrice = (e: Entry) => {
  if (e.kind === 'steam') return e.w.free ? 0 : e.w.price == null ? Infinity : toShown(e.w.price / 100, e.w.currency ?? 'USD') ?? e.w.price / 100;
  return e.x.price == null ? Infinity : toShown(e.x.price, e.x.currency ?? 'USD') ?? e.x.price;
};
const entryAdded = (e: Entry) => (e.kind === 'steam' ? e.w.added : e.x.added);
const entryKey = (e: Entry) => (e.kind === 'steam' ? `s${e.w.appid}` : `t${e.x.gid}`);

function sortEntries(list: Entry[], sort: Sort) {
  const steam = sorted(list.flatMap((e) => (e.kind === 'steam' ? [e.w] : [])), sort).map((w): Entry => ({ kind: 'steam', w }));
  const mine = list.flatMap((e) => (e.kind === 'tessera' ? [e] : [])).sort((a, b) => entryAdded(b) - entryAdded(a));
  // Steam's own order first, then what was added here, newest first
  if (sort === 'priority' || sort === 'release') return [...steam, ...mine];
  const v = [...steam, ...mine];
  if (sort === 'discount') v.sort((a, b) => entryCut(b) - entryCut(a));
  if (sort === 'price') v.sort((a, b) => entryPrice(a) - entryPrice(b));
  if (sort === 'added') v.sort((a, b) => entryAdded(b) - entryAdded(a));
  return v;
}

export function WishlistView() {
  const { wishlist, refreshWishlist, demo, accounts, fxAt } = useStore();
  const tracked = useTracked();
  const [sort, setSort] = useState<Sort>('priority');
  const [show, setShow] = useState<Show>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = useMemo(() => wishlist?.items ?? [], [wishlist]);
  const entries = useMemo<Entry[]>(() => [...items.map((w): Entry => ({ kind: 'steam', w })), ...tracked.map((x): Entry => ({ kind: 'tessera', x }))], [items, tracked]);
  const counts: Record<Show, number> = { all: entries.length, sale: entries.filter(entrySale).length, out: entries.filter(entryOut).length, soon: entries.filter(entrySoon).length };
  const steam = demo || accounts.some((a) => a.platform === 'steam');
  // every store's price for the whole list, two requests in all (cached for a few hours)
  const [prices, setPrices] = useState<WishPrices | null>(null);
  const ids = useMemo(() => items.map((w) => w.appid).join(','), [items]);
  useEffect(() => {
    if (!ids) return;
    if (demo) {
      // SAMPLE: the browser demo cannot reach IsThereAnyDeal
      setPrices({ hasKey: true, apps: { 61: true }, items: Object.fromEntries(items.map((w) => { const p = samplePrices(w.name); return [String(w.appid), { gid: 'sample', deals: p.deals ?? [], low: p.low ?? null }]; })) });
      return;
    }
    let live = true;
    api.wishlistPrices(ids.split(',').map(Number)).then((p) => { if (live) setPrices(p); }).catch(() => {});
    return () => { live = false; };
  }, [ids, demo]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = async () => {
    setBusy(true); setError(null);
    try { await refreshWishlist(true); } catch (e) { setError(String(e)); }
    setBusy(false);
  };

  const spot = useMemo(() => {
    const sale = [...items].filter(onSale).sort((a, b) => b.discount - a.discount)[0];
    return sale ?? sorted(items, 'priority').find(isOut) ?? items[0] ?? null;
  }, [items]);
  const pickOf = (id: Show) => entries.filter((e) => (id === 'sale' ? entrySale(e) : id === 'out' ? entryOut(e) && (show !== 'all' || !entrySale(e)) : id === 'soon' ? entrySoon(e) : true));
  const sections: [Show, string, Entry[]][] = show === 'all'
    ? [['sale', t('İndirimde'), pickOf('sale')], ['out', t('Çıkmış'), pickOf('out')], ['soon', t('Yakında'), pickOf('soon')]]
    : [[show, '', pickOf(show)]];
  const TILES: { id: Show; label: string }[] = [
    { id: 'all', label: t('Hepsi') }, { id: 'sale', label: t('İndirimde') }, { id: 'out', label: t('Çıkmış') }, { id: 'soon', label: t('Yakında') },
  ];
  void fxAt;

  return (
    <div className="page wl-page">
      <div className="sc-ambient" aria-hidden="true">{spot && <img src={spot.header ?? ''} alt="" />}</div>
      <StoreTabs at="wishlist" />
      <header className="sc-head">
        <div>
          <h1>{t('İstek listesi')}</h1>
          <p className="title-meta">
            {wishlist?.checkedAt ? <>{t('son bakış')} {ago(new Date(wishlist.checkedAt * 1000)).toLocaleLowerCase(locale)}</> : null}
          </p>
        </div>
        {steam && !demo && (
          <button className="btn" onClick={reload} disabled={busy}>
            <RefreshCw size={15} strokeWidth={1.8} className={busy ? 'spin' : ''} /> {busy ? t('Bakılıyor…') : t('Fiyatları yenile')}
          </button>
        )}
      </header>

      {steam && !demo && prices && !prices.hasKey && items.length > 0 && (
        <p className="wish-hint muted small">{t('Başka mağazalarda daha ucuzu var mı görmek için Ayarlar → Hesaplar’dan IsThereAnyDeal anahtarı ekle.')}</p>
      )}
      {entries.length === 0 && (
        <div className="panel empty-panel">
          <p>{steam ? t('İstek listen boş. Keşfet’te bir oyunun sayfasından “İstek listesine ekle”yi seç.') : t('Steam hesabını bağlarsan Steam istek listen buraya gelir. Keşfet’te bir oyunun sayfasından da ekleyebilirsin.')}</p>
        </div>
      )}
      {error && <div className="panel empty-panel"><p>{error}</p></div>}

      {spot && show === 'all' && <Spotlight w={spot} prices={prices} />}

      {entries.length > 0 && (
        <div className="wl-bar">
          <div className="wl-tiles" role="group" aria-label={t('Göster')}>
            {TILES.map((x) => (
              <button key={x.id} className={`wl-tile is-${x.id}`} aria-pressed={show === x.id} onClick={() => setShow(x.id)} disabled={x.id !== 'all' && counts[x.id] === 0}>
                <b className="num">{counts[x.id]}</b>
                <span>{x.label}</span>
              </button>
            ))}
          </div>
          <label className="wl-sort">
            <span>{t('Sırala')}</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t('Sırala')}>
              {SORTS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </label>
        </div>
      )}

      {sections.map(([id, label, list]) => list.length > 0 && (
        <section key={id} className={label ? 'sc-section' : ''}>
          {label && <h2 className="sc-title">{label}<span className="num">{list.length}</span></h2>}
          <div className="wl-grid">
            {sortEntries(list, sort).map((e, i) => (e.kind === 'steam'
              ? <Card key={entryKey(e)} w={e.w} i={i} prices={prices} />
              : <TrackCard key={entryKey(e)} x={e.x} i={i} />))}
          </div>
        </section>
      ))}
      {entries.length > 0 && sections.every(([, , l]) => l.length === 0) && <p className="muted">{t('Bu seçimde oyun yok.')}</p>}
    </div>
  );
}
