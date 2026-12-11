// "Mağaza": finding a game and its prices, and the wishlist, under one page with two tabs.
// The wishlist is one list: the Steam wishlist and the games added in Tessera.
import { Bookmark, Compass } from 'lucide-react';
import { useStore } from '../store';
import { useTracked } from './Track';
import type { Tracked, WishItem } from '../lib/backend';
import { t } from '../lib/i18n';

/** a game added in Tessera counts as a deal when it is cheaper than when added, or at the price waited for */
export const trackedDeal = (x: Tracked) =>
  x.price != null && ((x.cut ?? 0) > 0 || (x.base != null && x.price < x.base - 0.001) || (x.target != null && x.price <= x.target + 0.001));

/** how many games are on the wishlist, and how many of them are on sale */
export function useWishCounts() {
  const { wishlist } = useStore();
  const tracked = useTracked();
  const steam: WishItem[] = wishlist?.items ?? [];
  return {
    all: steam.length + tracked.length,
    sale: steam.filter((w) => w.discount > 0).length + tracked.filter(trackedDeal).length,
  };
}

export function StoreTabs({ at }: { at: 'find' | 'wishlist' }) {
  const { go } = useStore();
  const n = useWishCounts();
  return (
    <nav className="store-tabs" aria-label={t('Mağaza')}>
      <button className="store-tab" aria-current={at === 'find' ? 'page' : undefined} onClick={() => at !== 'find' && go({ name: 'shop' })}>
        <Compass size={15} strokeWidth={1.8} /> {t('Keşfet')}
      </button>
      <button className="store-tab" aria-current={at === 'wishlist' ? 'page' : undefined} onClick={() => at !== 'wishlist' && go({ name: 'wishlist' })}>
        <Bookmark size={15} strokeWidth={1.8} /> {t('İstek listesi')}
        {n.all > 0 && <span className="store-tab-n num">{n.all}</span>}
        {n.sale > 0 && <span className="store-tab-sale">{t('{0} indirimde', n.sale)}</span>}
      </button>
    </nav>
  );
}
