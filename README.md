# Tessera

**English** · [Türkçe](README.tr.md)

An open source game library for Windows that brings your Steam, Epic, GOG, Xbox, Battle.net, EA and Ubisoft games and your retro ROMs together in one place.

**[Download](https://github.com/Labryse/tessera-app/releases/latest)** · Windows 10/11 · Free · GPL-3.0 · [Code signing policy](CODE_SIGNING.md)

![Library](docs/screenshots/en/library.webp)

## Library

Games from every store show up in one list. A game you own in two stores becomes a single card, with the play time added up. Filter by genre, tag, play time, score or Steam Deck support, and build categories that fill themselves from filters, or bring over the collections you made in Steam. Coming from Playnite? Tessera reads its library and brings over play time, categories, favourites, scores, notes and statuses. The disk space page shows what each installed game takes up and points out the ones you haven't opened in months. When you can't decide what to play, Tessera picks a game for you, from the whole library or just the category you are in, and you can narrow it to one or more genres and categories first.

## Game page

![Game page](docs/screenshots/en/game.webp)

A game's details, screenshots, achievements, your sessions and notes are on one page. At the bottom of the page are about twenty games like it, picked from its genres and ranked by how well they are liked. Store prices sit side by side, in lira when Tessera is in Turkish and in dollars in English. The Store page has two tabs: Discover, where you search any game and see its price in every store, opens on picks drawn from the games you play and rate highly, this week's best sellers, popular categories and every Steam tag; pick several genres at once and sort by best sellers, best rated, trending or new. The Wishlist tab is one list: your Steam wishlist and the games you add from any store's price page. When a game on it goes on sale or gets cheaper, the bell beside the logo lights up; open it to see the notes and tick them off as read, and a Windows notification comes too if you want it. Store buttons open the store's own app when it is installed and already running, otherwise the page opens in your browser. Suggestions you don't want can be hidden with one click, and the games Epic and Steam are giving away right now sit at the top of the shop, with a notification when a new one starts if you want it.

## Statistics

![Statistics](docs/screenshots/en/stats.webp)

How much you play each week, the hours you play most, and how long it would take to finish the games in your backlog. There is a year in review too, and a year, a month, your genres or a single game can be turned into a picture card to share.

## Retro

![Retro](docs/screenshots/en/retro.webp)

Point Tessera at your ROM folder. It recognises the games, finds their covers and opens them with the emulator you choose. Switch games (NSP, XCI) are recognised by their title id and open in Eden, Ryujinx or another Switch emulator. Link your RetroAchievements account to see achievements as well.

## Big screen

![Big screen](docs/screenshots/en/big-screen.webp)

A full-screen mode for the TV and a controller. Open it with F11, or with Start or the Xbox/PS button on your controller (Tessera asks first). The rest of the app works with a controller too: the d-pad moves between controls, A presses, B goes back.

## Theme studio

![Theme studio](docs/screenshots/en/theme-studio.webp)

Five plain themes keep out of the way: Graphite, Linen, Abyss, Sorbet and Ember. Twelve special themes go further than colour and change the whole app, down to the search box, buttons, switches and the way pages come in: Aero, Y2K glass with bubbles rising over a bright sky; Pixel, an 8-bit console; Classic, a nineties desktop; Phosphor, a green CRT terminal; Blueprint, a technical drawing; Notebook, handwriting on ruled paper; Deco, black lacquer and gold; Sumi, ink on rice paper with a vermilion seal; Synthwave, a neon sunset over a rolling grid; Riso, a two-ink print slightly off register; Comic, bold ink lines, halftone dots and speech bubbles; and Atlas, a topographic map. A light and a dark theme can follow Windows' own light or dark mode. Besides the ready-made themes you can make your own: colours, fonts, corners, a background picture, effects over the screen (scanlines, a passing band of light, bubbles, snow, film grain), how pages come in, the shape of buttons, switches and bars, line weights, where the menu sits, a game list column, which parts are shown, even the words in the menu. Changes show on the app as you make them. Themes can be copied as code and shared.

## Privacy

- No account is linked on its own; you choose what to link.
- You sign in on the platform's own page, so Tessera never sees your password. Keys are kept in Windows Credential Manager.
- Your data stays on your computer. Tessera has no server.
- Once a day Tessera copies its database and keeps the last seven days; you can go back to any of them from the settings.
- Error reports go nowhere unless you send them.

[PRIVACY.md](PRIVACY.md) lists every server Tessera connects to and why.

## Development

```bash
npm install
npx tauri dev
```

To work on the interface only, `npm run dev` is enough; it opens in the browser with a sample library. For sources, how the connections work, releases and tests, see [docs/AYRINTILAR.md](docs/AYRINTILAR.md) (in Turkish).

## License

[GPL-3.0-or-later](LICENSE). Prices come from [IsThereAnyDeal](https://isthereanydeal.com/); Tessera is not affiliated with them. Game names and images belong to their owners.
