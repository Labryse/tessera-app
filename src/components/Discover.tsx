// Finding games: the shelf of similar games under a game's page, and the
// discovery half of "Oyun ara" (picks from what you play, genres to browse,
// every Steam tag). The data is the Steam store's; a card opens the game's price
// page when IsThereAnyDeal knows it, its Steam page otherwise.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BookmarkCheck, BookmarkPlus, ChevronDown, EyeOff, Search, Sparkles, X } from 'lucide-react';
import { useStore } from '../store';
import { api, type FindCard, type FindCategory, type FindTag } from '../lib/backend';
import { openStore } from './Stores';
import { steamMoney } from '../lib/money';
import { totalMinutes, type Game } from '../data/library';
import { steamApp } from './News';
import { Img } from './bits';
import { follow, unfollow, useTracked } from './Track';
import { t as tr, locale } from '../lib/i18n';

// ---------------------------------------------------------------- the library, as the store sees it

/** every Steam app the user has, merged copies included */
export function ownedApps(games: Game[]): number[] {
  const out = new Set<number>();
  for (const g of games) {
    for (const c of [g, ...(g.mergedFrom ?? [])]) {
      const a = steamApp(c) ?? c.steamAppId ?? null;
      if (a) out.add(a);
    }
  }
  return [...out];
}

/** how much each played game says about the user's taste: time, then the score and what they made of it */
export function tasteWeights(games: Game[]): [number, number][] {
  const out: [number, number][] = [];
  for (const g of games) {
    const a = steamApp(g) ?? g.steamAppId ?? null;
    if (!a) continue;
    const hours = totalMinutes(g) / 60;
    if (hours < 1 && g.rating == null && !g.favorite) continue;
    let w = Math.log2(1 + hours);
    if (g.rating != null) w *= Math.max(0.2, (g.rating - 4) / 4);
    if (g.favorite) w *= 1.6;
    if (g.status === 'completed' || g.status === 'hundred') w *= 1.25;
    if (g.status === 'dropped') w *= 0.25;
    if (w > 0.2) out.push([a, Math.round(w * 100) / 100]);
  }
  return out.sort((x, y) => y[1] - x[1]).slice(0, 80);
}

/** the taste with the games the user waved away weighing against their tags */
export function tasteWithDismissed(games: Game[], dismissed: number[]): [number, number][] {
  return [...tasteWeights(games), ...dismissed.slice(-60).map((a): [number, number] => [a, -1.5])];
}

// ---------------------------------------------------------------- the browser demo

// SAMPLE: the browser demo cannot reach the Steam store
const SAMPLE: [number, string, string[], number, number][] = [
  [1145360, 'Hades', ['Aksiyon Roguelike', 'Mitoloji'], 98, 280000], [588650, 'Dead Cells', ['Rogue-lite', 'Metroidvania'], 97, 190000],
  [250900, 'The Binding of Isaac: Rebirth', ['Rogue-like', 'Zindan Keşfi'], 97, 180000], [881100, 'Noita', ['Rogue-lite', 'Fizik'], 95, 60000],
  [1942280, 'Brotato', ['Aksiyon Roguelike', 'Arena Nişancısı'], 95, 90000], [367520, 'Hollow Knight', ['Metroidvania', 'Souls-like'], 97, 400000],
  [1245620, 'ELDEN RING', ['Souls-like', 'Açık Dünya'], 93, 900000], [292030, 'The Witcher 3: Wild Hunt', ['Açık Dünya', 'RYO'], 96, 800000],
  [413150, 'Stardew Valley', ['Çiftçilik Simülatörü', 'İç Isıtıcı'], 98, 700000], [105600, 'Terraria', ['Sandbox', 'Hayatta Kalma'], 97, 1100000],
  [892970, 'Valheim', ['Açık Dünya Hayatta Kalma İnşa'], 93, 400000], [374320, 'DARK SOULS III', ['Souls-like', 'Aksiyon RYO'], 94, 300000],
  [814380, 'Sekiro: Shadows Die Twice', ['Souls-like', 'Ninja'], 95, 250000], [1086940, 'Baldur’s Gate 3', ['CRPG', 'Sıra Tabanlı'], 96, 600000],
  [1091500, 'Cyberpunk 2077', ['Cyberpunk', 'Açık Dünya'], 86, 800000], [2050650, 'Resident Evil 4', ['Hayatta Kalma - Korku'], 96, 120000],
];
const sampleArt = (a: number) => {
  const u = (f: string) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${a}/${f}`;
  return { header: u('header.jpg'), capsule: u('library_600x900.jpg'), hero: u('library_hero.jpg'), wide: u('capsule_616x353.jpg') };
};
const sampleCards = (skip = 0, why: string | null = null): FindCard[] =>
  [...SAMPLE.slice(skip), ...SAMPLE.slice(0, skip)].map(([appid, title, tags, score, reviews]) => ({
    appid, title, art: sampleArt(appid), score, reviews, label: score >= 95 ? tr('Son Derece Olumlu') : tr('Çok Olumlu'), tags,
    price: { final: `$${(9.99 + (appid % 50)).toFixed(2)}`, original: null, cut: appid % 3 === 0 ? 40 : 0, cents: Math.round((9.99 + (appid % 50)) * 100), currency: 'USD' }, released: null, why,
  }));
const SAMPLE_TAGS = ['Aksiyon RYO', 'Açık Dünya', 'Souls-like', 'Metroidvania', 'Aksiyon Roguelike', 'Roguelike Deste Oluşturma', 'Hayatta Kalma',
  'Korku', 'Şehir Kurma', 'Koloni Simülatörü', 'Otomasyon', 'Büyük Strateji', 'FPS', 'Dövüş', 'Yarış', 'Spor', 'Bulmaca', 'Platform', 'İç Isıtıcı', 'Görsel Roman'];

/** the same data for the wide-screen mode */
export const findData = {
  forYou: async (demo: boolean, games: Game[], dismissed: number[]) => demo
    ? sampleCards(4, tr('Aksiyon Roguelike'))
    : (await api.findForYou(tasteWithDismissed(games, dismissed), [...ownedApps(games), ...dismissed])).items.filter((c) => !dismissed.includes(c.appid)),
  categories: async (demo: boolean): Promise<FindCategory[]> => demo
    ? SAMPLE_TAGS.slice(0, 12).map((name, i) => ({ id: i, name, art: sampleArt(SAMPLE[i % SAMPLE.length][0]) }))
    : api.findCategories(),
  browse: async (demo: boolean, tag: number, owned: number[]) => demo
    ? sampleCards(tag % SAMPLE.length).filter((c) => !owned.includes(c.appid))
    : (await api.findBrowse([tag], 'popular', owned)).items,
};

// ---------------------------------------------------------------- a card

function useOpenCard() {
  const { go, demo, notify } = useStore();
  return async (c: FindCard) => {
    if (demo) { notify(tr('{0}: fiyat sayfası masaüstü uygulamasında açılır', c.title)); return; }
    try {
      const gid = await api.shopGidForApp(c.appid);
      if (gid) { go({ name: 'shop', gid }); return; }
    } catch { /* fall through to Steam */ }
    void openStore(`https://store.steampowered.com/app/${c.appid}`, c.appid);
  };
}

function Price({ p }: { p: FindCard['price'] }) {
  if (!p) return null;
  if ('free' in p) return <span className="fc-price"><b>{tr('Ücretsiz')}</b></span>;
  if (!p.final) return null;
  return (
    <span className={`fc-price ${p.cut > 0 ? 'is-sale' : ''}`}>
      {p.cut > 0 && <span className="fc-cut num">−%{p.cut}</span>}
      {p.cut > 0 && p.original && <s className="num">{steamMoney(p.originalCents, p.currency, p.original)}</s>}
      <b className="num">{steamMoney(p.cents, p.currency, p.final)}</b>
    </span>
  );
}

/** "not interested" and "follow" on a suggestion; the gid is the price page's, found once */
function useCardActions() {
  const { prefs, setPref, notify, demo } = useStore();
  const tracked = useTracked();
  const [gids, setGids] = useState<Record<number, string | null>>({});
  const dismiss = (c: FindCard) => {
    if (!prefs.dismissed.includes(c.appid)) setPref('dismissed', [...prefs.dismissed, c.appid].slice(-400));
    notify(tr('{0} bir daha önerilmeyecek', c.title));
  };
  const gidOf = async (c: FindCard) => {
    if (c.appid in gids) return gids[c.appid];
    const g = demo ? `demo-${c.appid}` : await api.shopGidForApp(c.appid).catch(() => null);
    setGids((m) => ({ ...m, [c.appid]: g }));
    return g;
  };
  const followed = (c: FindCard) => { const g = gids[c.appid]; return !!g && tracked.some((x) => x.gid === g); };
  const toggleFollow = async (c: FindCard) => {
    const g = await gidOf(c);
    if (!g) { void openStore(`https://store.steampowered.com/app/${c.appid}`, c.appid); return; }
    try {
      if (tracked.some((x) => x.gid === g)) { await unfollow(g); notify(tr('İstek listesinden çıkarıldı')); }
      else { await follow(g, c.title, c.art.header); notify(tr('İstek listene eklendi · ucuzlayınca zil çalacak')); }
    } catch (e) { notify(String(e)); }
  };
  return { dismiss, toggleFollow, followed, dismissed: prefs.dismissed };
}
type CardActions = ReturnType<typeof useCardActions>;

export function FindCardView({ c, i, onOpen, acts }: { c: FindCard; i: number; onOpen: (c: FindCard) => void; acts?: CardActions }) {
  const card = (
    <button className="fc" style={{ '--i': Math.min(i, 16) } as CSSProperties} onClick={() => onOpen(c)} title={c.title}>
      <span className="fc-art">
        <Img srcs={[c.art.header, c.art.wide, c.art.capsule]} className="fc-img" fallback={<span className="fc-none">{c.title}</span>} holder="fc-holder" />
        {c.score != null && <span className={`fc-score ${c.score >= 90 ? 'is-high' : c.score >= 75 ? '' : 'is-low'}`} title={c.label ?? undefined}>%{Math.round(c.score)}</span>}
      </span>
      <span className="fc-body">
        <span className="fc-title">{c.title}</span>
        <span className="fc-meta">
          {c.why ? <span className="fc-why"><Sparkles size={11} strokeWidth={2} /> {c.why}</span> : c.tags.slice(0, 2).map((t) => <span key={t} className="fc-tag">{t}</span>)}
          <Price p={c.price} />
        </span>
      </span>
    </button>
  );
  if (!acts) return card;
  const on = acts.followed(c);
  return (
    <div className="fc-cell">
      {card}
      <span className="fc-acts">
        <button className="fc-act" onClick={() => acts.dismiss(c)} title={tr('İlgilenmiyorum')} aria-label={tr('İlgilenmiyorum')}><EyeOff size={14} strokeWidth={2} /></button>
        <button className={`fc-act ${on ? 'is-on' : ''}`} onClick={() => acts.toggleFollow(c)} title={on ? tr('İstek listesinden çıkar') : tr('İstek listesine ekle')} aria-label={on ? tr('İstek listesinden çıkar') : tr('İstek listesine ekle')}>
          {on ? <BookmarkCheck size={14} strokeWidth={2} /> : <BookmarkPlus size={14} strokeWidth={2} />}
        </button>
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- under a game's page

/** games like this one, best first: its strongest Steam tags (or its genres), ranked by reviews */
export function SimilarGames({ g }: { g: Game }) {
  const { games, demo } = useStore();
  const open = useOpenCard();
  const acts = useCardActions();
  const [data, setData] = useState<{ tags: string[]; items: FindCard[] } | null>(null);
  const [all, setAll] = useState(false);
  const appid = steamApp(g) ?? g.steamAppId ?? null;
  const names = useMemo(() => [...g.storeTags.slice(0, 12), ...g.genres], [g.storeTags, g.genres]);
  const owned = useMemo(() => [...ownedApps(games), ...acts.dismissed], [games, acts.dismissed]);
  const box = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);

  // asked for only when the shelf is close to the screen
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near) return;
    setData(null); setAll(false);
    if (demo) { setData({ tags: names.slice(0, 3), items: sampleCards((appid ?? 3) % SAMPLE.length).filter((c) => c.appid !== appid) }); return; }
    if (!appid && !names.length) { setData({ tags: [], items: [] }); return; }
    let live = true;
    api.findSimilar(appid, names, owned).then((r) => { if (live) setData(r); }).catch(() => { if (live) setData({ tags: [], items: [] }); });
    return () => { live = false; };
  }, [near, g.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = data ? data.items.filter((c) => !acts.dismissed.includes(c.appid)) : [];
  if (data && !items.length) return <section ref={box} />;
  const shown = all ? items : items.slice(0, 10);
  return (
    <section className="similar" ref={box} aria-label={tr('Benzer oyunlar')}>
      <div className="similar-head">
        <h2 className="section-title">{tr('Bunu sevdiysen')}</h2>
        {data && data.tags.length > 0 && <span className="similar-tags">{data.tags.map((t) => <span key={t} className="fc-tag">{t}</span>)}</span>}
      </div>
      <div className="fc-grid">
        {data ? shown.map((c, i) => <FindCardView key={c.appid} c={c} i={i} onOpen={open} acts={acts} />) : Array.from({ length: 5 }, (_, i) => <span key={i} className="fc-skel" />)}
      </div>
      {items.length > 10 && !all && (
        <button className="btn btn-ghost similar-more" onClick={() => setAll(true)}><ChevronDown size={15} strokeWidth={1.8} /> {tr('{0} öneri daha', items.length - 10)}</button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the discovery half of "Oyun ara"

type Sort = 'popular' | 'best' | 'trending' | 'new';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'popular', label: tr('Çok satanlar') },
  { id: 'best', label: tr('En beğenilenler') },
  { id: 'trending', label: tr('Yükselenler') },
  { id: 'new', label: tr('Yeni çıkanlar') },
];

// kept while the user opens a game and comes back
let cache: { forYou?: { tags: FindTag[]; items: FindCard[] }; cats?: FindCategory[]; tags?: FindTag[]; pick: FindTag[]; sort: Sort } = { pick: [], sort: 'popular' };

/** the genre chooser with its results, picks from the user's taste, and the genre tiles */
export function DiscoverHome() {
  const { games, demo, setPref } = useStore();
  const open = useOpenCard();
  const acts = useCardActions();
  const owned = useMemo(() => [...ownedApps(games), ...acts.dismissed], [games, acts.dismissed]);
  const fresh = (l: FindCard[]) => l.filter((c) => !acts.dismissed.includes(c.appid));
  const [forYou, setForYou] = useState(cache.forYou ?? null);
  const [cats, setCats] = useState<FindCategory[] | null>(cache.cats ?? null);
  const [allTags, setAllTags] = useState<FindTag[] | null>(cache.tags ?? null);
  const [pick, setPickState] = useState<FindTag[]>(cache.pick);
  const [sort, setSortState] = useState<Sort>(cache.sort);
  const [results, setResults] = useState<FindCard[] | null>(null);
  const [moreTags, setMoreTags] = useState(false);
  const [tagQ, setTagQ] = useState('');
  const [youAll, setYouAll] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const setPick = (p: FindTag[]) => { cache.pick = p; setPickState(p); };
  const setSort = (s: Sort) => { cache.sort = s; setSortState(s); };

  useEffect(() => {
    if (cache.forYou && cache.cats) return;
    let live = true;
    (async () => {
      if (demo) {
        const f = { tags: SAMPLE_TAGS.slice(0, 5).map((name, id) => ({ id, name })), items: sampleCards(4, tr('Aksiyon Roguelike')) };
        const c = SAMPLE_TAGS.map((name, i) => ({ id: i, name, art: sampleArt(SAMPLE[i % SAMPLE.length][0]) }));
        cache = { ...cache, forYou: f, cats: c, tags: SAMPLE_TAGS.map((name, id) => ({ id, name })) };
        setForYou(f); setCats(c); setAllTags(cache.tags!);
        return;
      }
      const [c, f] = await Promise.all([
        api.findCategories().catch(() => [] as FindCategory[]),
        api.findForYou(tasteWithDismissed(games, acts.dismissed), owned).catch(() => ({ tags: [], items: [] })),
      ]);
      if (!live) return;
      cache = { ...cache, cats: c, forYou: f };
      setCats(c); setForYou(f);
    })();
    return () => { live = false; };
  }, [demo]); // eslint-disable-line react-hooks/exhaustive-deps

  // the long list of every tag, fetched the first time it is opened
  useEffect(() => {
    if (!moreTags || allTags) return;
    api.findTags().then((t) => { cache.tags = t; setAllTags(t); }).catch(() => setAllTags([]));
  }, [moreTags, allTags]);

  const key = pick.map((p) => p.id).join(',');
  useEffect(() => {
    setResults(null);
    if (!pick.length) return;
    if (demo) { setResults(sampleCards(pick[0].id % SAMPLE.length).filter((c) => !owned.includes(c.appid))); return; }
    let live = true;
    api.findBrowse(pick.map((p) => p.id), sort, owned).then((r) => { if (live) setResults(r.items); }).catch(() => { if (live) setResults([]); });
    return () => { live = false; };
  }, [key, sort, demo]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (t: FindTag) => {
    const on = pick.some((p) => p.id === t.id);
    setPick(on ? pick.filter((p) => p.id !== t.id) : [...pick, t]);
    // once the page has the results, bring the chooser and them into view
    if (!on) window.setTimeout(() => top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 40);
  };
  const isOn = (id: number) => pick.some((p) => p.id === id);
  const chips = cats ?? [];
  const filteredTags = (allTags ?? []).filter((t) => !tagQ.trim() || t.name.toLocaleLowerCase(locale).includes(tagQ.trim().toLocaleLowerCase(locale)));

  return (
    <>
      <section className="find-genres" ref={top} aria-label={tr('Türler')}>
        <div className="shop-section-head">
          <h2 className="sc-title">{tr('Türe göre')}</h2>
          {pick.length > 0 && <button className="link" onClick={() => setPick([])}>{tr('Temizle')}</button>}
        </div>
        <div className="find-chips" role="group" aria-label={tr('Türler')}>
          {pick.filter((p) => !chips.some((c) => c.id === p.id)).map((t) => (
            <button key={t.id} aria-pressed onClick={() => toggle(t)}>{t.name} <X size={12} strokeWidth={2} /></button>
          ))}
          {chips.map((c) => <button key={c.id} aria-pressed={isOn(c.id)} onClick={() => toggle(c)}>{c.name}</button>)}
          <button className={`find-more ${moreTags ? 'is-open' : ''}`} onClick={() => setMoreTags((v) => !v)} aria-expanded={moreTags}>
            {tr('Tüm etiketler')} <ChevronDown size={13} strokeWidth={2} />
          </button>
        </div>
        {moreTags && (
          <div className="find-alltags">
            <label className="find-tagsearch">
              <Search size={15} strokeWidth={1.8} />
              <input value={tagQ} onChange={(e) => setTagQ(e.target.value)} placeholder={tr('Etiket ara')} aria-label={tr('Etiket ara')} autoFocus />
            </label>
            <div className="find-chips is-small">
              {!allTags && <span className="muted small">{tr('Yükleniyor…')}</span>}
              {filteredTags.slice(0, 400).map((t) => <button key={t.id} aria-pressed={isOn(t.id)} onClick={() => toggle(t)}>{t.name}</button>)}
            </div>
          </div>
        )}

        {pick.length > 0 && (
          <div className="find-results">
            <div className="find-results-head">
              <span className="find-results-title">{pick.map((p) => p.name).join(' + ')}</span>
              <div className="segmented segmented-text" role="group" aria-label={tr('Sırala')}>
                {SORTS.map((s) => <button key={s.id} aria-pressed={sort === s.id} onClick={() => setSort(s.id)}>{s.label}</button>)}
              </div>
            </div>
            {results && results.length === 0 && <p className="muted shop-none">{tr('Bu türlerin hepsini taşıyan bir oyun bulunamadı.')}</p>}
            <div className="fc-grid">
              {results ? fresh(results).map((c, i) => <FindCardView key={c.appid} c={c} i={i} onOpen={open} acts={acts} />) : Array.from({ length: 10 }, (_, i) => <span key={i} className="fc-skel" />)}
            </div>
          </div>
        )}
      </section>

      {!pick.length && (
        <>
          {(forYou === null || fresh(forYou.items).length > 0) && (
            <section className="find-foryou" aria-label={tr('Sana göre')}>
              <div className="shop-section-head">
                <h2 className="sc-title">{tr('Sana göre')}</h2>
                {forYou && forYou.tags.length > 0 && (
                  <span className="find-taste">
                    <span className="muted small">{tr('Sevdiğin türler')}</span>
                    {forYou.tags.slice(0, 5).map((t) => <button key={t.id} className="fc-tag is-btn" onClick={() => toggle(t)}>{t.name}</button>)}
                  </span>
                )}
              </div>
              <div className="fc-grid">
                {forYou ? (youAll ? fresh(forYou.items) : fresh(forYou.items).slice(0, 10)).map((c, i) => <FindCardView key={c.appid} c={c} i={i} onOpen={open} acts={acts} />)
                  : Array.from({ length: 5 }, (_, i) => <span key={i} className="fc-skel" />)}
              </div>
              <div className="find-foot">
                {forYou && fresh(forYou.items).length > 10 && !youAll && (
                  <button className="btn btn-ghost similar-more" onClick={() => setYouAll(true)}><ChevronDown size={15} strokeWidth={1.8} /> {tr('{0} öneri daha', fresh(forYou.items).length - 10)}</button>
                )}
                {acts.dismissed.length > 0 && (
                  <button className="link-btn find-undismiss" onClick={() => { setPref('dismissed', []); cache.forYou = undefined; }}>{tr('Gizlenen {0} öneriyi geri getir', acts.dismissed.length)}</button>
                )}
              </div>
            </section>
          )}

          {cats && cats.length > 0 && (
            <section className="find-cats" aria-label={tr('Popüler kategoriler')}>
              <div className="shop-section-head"><h2 className="sc-title">{tr('Popüler kategoriler')}</h2></div>
              <div className="find-cat-grid">
                {cats.map((c, i) => (
                  <button key={c.id} className="find-cat" style={{ '--i': Math.min(i, 16) } as CSSProperties} onClick={() => toggle(c)}>
                    {c.art && <Img srcs={[c.art.hero, c.art.wide, c.art.header]} className="find-cat-img" holder="fc-holder" />}
                    <span className="find-cat-name">{c.name}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
