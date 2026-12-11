// Games added to the wishlist in Tessera (any store, from the store page): the list, the
// add button with the price to wait for. The Rust side asks their prices again every few
// hours; a game that gets cheaper rings the bell.
import { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { BookmarkCheck, BookmarkPlus } from 'lucide-react';
import { useStore } from '../store';
import { api, isDesktop, type Tracked } from '../lib/backend';
import { cheapest, samplePrices } from './Stores';
import { fromShown, shown, toShown } from '../lib/money';

import { t } from '../lib/i18n';
// one list for every component on screen
let list: Tracked[] | null = null;
const subs = new Set<(l: Tracked[]) => void>();
const publish = (l: Tracked[]) => { list = l; subs.forEach((f) => f(l)); };

// SAMPLE: in the browser demo the list lives in memory, with made-up prices
function sampleTrack(gid: string, title: string, art: string | null): Tracked {
  const best = cheapest(samplePrices(title).deals ?? []);
  return { gid, title, art, added: Math.floor(Date.now() / 1000), target: null, base: best ? best.regular : null, price: best?.price ?? null, regular: best?.regular, cut: best?.cut, currency: best?.currency, shop: best?.shop, shopId: best?.shopId };
}

export function useTracked() {
  const [l, setL] = useState<Tracked[]>(list ?? []);
  useEffect(() => {
    subs.add(setL);
    if (list === null) {
      if (isDesktop) api.trackList().then(publish).catch(() => publish([]));
      else publish([]);
    }
    return () => { subs.delete(setL); };
  }, []);
  return l;
}

/** the Rust side checked the prices again */
export function useTrackedEvents() {
  useEffect(() => {
    if (!isDesktop) return;
    const off = listen<Tracked[]>('tracked', ({ payload }) => { if (Array.isArray(payload)) publish(payload); });
    return () => { void off.then((f) => f()); };
  }, []);
}

export async function follow(gid: string, title: string, art: string | null) {
  if (!isDesktop) { publish([sampleTrack(gid, title, art), ...(list ?? [])]); return; }
  publish(await api.trackAdd(gid, title, art));
}
export async function unfollow(gid: string) {
  if (!isDesktop) { publish((list ?? []).filter((x) => x.gid !== gid)); return; }
  publish(await api.trackRemove(gid));
}
async function setTarget(gid: string, target: number | null) {
  if (!isDesktop) { publish((list ?? []).map((x) => (x.gid === gid ? { ...x, target } : x))); return; }
  publish(await api.trackTarget(gid, target));
}

/** a price to wait for, written in the shown money (the store's own is kept) */
const asShown = (v: number | null | undefined, cur: string) => {
  if (v == null) return '';
  const x = toShown(v, cur);
  return x == null ? String(v) : String(Math.round(x * 100) / 100);
};

/** "İstek listesine ekle" on a game's page; once added, the price to wait for */
export function FollowButton({ gid, title, art }: { gid: string; title: string; art: string | null }) {
  const { notify, fxAt } = useStore();
  const tracked = useTracked();
  const mine = tracked.find((x) => x.gid === gid);
  const cur = mine?.currency ?? 'USD';
  const [busy, setBusy] = useState(false);
  const [target, setTargetText] = useState(asShown(mine?.target, cur));
  useEffect(() => { setTargetText(asShown(mine?.target, cur)); }, [mine?.target, cur, fxAt]);

  const toggle = async () => {
    setBusy(true);
    try {
      if (mine) { await unfollow(gid); notify(t('İstek listesinden çıkarıldı')); }
      else { await follow(gid, title, art); notify(t('İstek listene eklendi · ucuzlayınca zil çalacak')); }
    } catch (e) { notify(String(e)); }
    setBusy(false);
  };
  const saveTarget = () => {
    const n = Number(target.replace(',', '.'));
    const back = target.trim() && n > 0 ? fromShown(n, cur) ?? n : null;
    const next = back == null ? null : Math.round(back * 100) / 100;
    if (next === (mine?.target ?? null) || target === asShown(mine?.target, cur)) return;
    setTarget(gid, next).catch((e) => notify(String(e)));
  };

  return (
    <div className="follow">
      <button className={`btn btn-sm ${mine ? 'is-following' : 'btn-accent'}`} onClick={toggle} disabled={busy || !title} aria-pressed={!!mine}>
        {mine ? <BookmarkCheck size={15} strokeWidth={1.8} /> : <BookmarkPlus size={15} strokeWidth={1.8} />}
        {mine ? t('İstek listende') : t('İstek listesine ekle')}
      </button>
      {mine && (
        <label className="follow-target">
          <span>{t('Hedef fiyat')}</span>
          <input inputMode="decimal" value={target} placeholder={mine.price != null ? String(Math.floor(Number(asShown(mine.price, cur)))) : '—'}
            onChange={(e) => setTargetText(e.target.value.replace(/[^\d.,]/g, ''))} onBlur={saveTarget}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} aria-label={t('Hedef fiyat')} />
          <span className="muted">{shown()}</span>
        </label>
      )}
    </div>
  );
}

/** a mark on a card of a game on the wishlist */
export function useIsTracked(gid: string) {
  return useTracked().some((x) => x.gid === gid);
}
