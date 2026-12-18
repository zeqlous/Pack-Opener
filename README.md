# Apex Pack Simulator

Open Apex Packs, replay past collection events, and see what an event really costs before you spend. Runs in the browser with vanilla JavaScript and no build step.

**Live:** https://zeqlous.github.io/Pack-Opener/

![Apex Pack Simulator](docs/preview.png)

## Features

| Mode | What it does |
|---|---|
| **Apex Packs** | Standard 3-item packs with Legendary pity (30) and Heirloom pity (500), live pity meters, rarity totals and a spend tracker. Open 1 to 500 packs at once. |
| **Godzilla Event** | Replay of the Nov 2026 collection event: 35 items, no duplicates, 2 free packs, 1,000 AC per pack, and one mythic, the Dorsal Dagger: 0.045% in every pack, guaranteed in the last. Open 1 or 4 packs at once. |
| **Cost Calculator** | Pick an event, see what its main reward really costs in plain words, and check what your budget gets you. Optional: enter your own event, or test it on up to 200k virtual players. |

- **Sound:** procedurally generated with the Web Audio API, so there are no audio files. Soft by default.
- **Hyper mode:** louder slot sounds, jackpot banners, screen flashes and shakes.
- **Accessibility:** keyboard-navigable tabs, native dialogs, screen-reader announcements for every pull, and WCAG AA colour contrast. Respects `prefers-reduced-motion`.
- **Shareable modes:** `#core`, `#godzilla` and `#calculator` links open the matching mode. Settings persist locally.

## Odds model

| Rule | Value |
|---|---|
| Legendary per item | 2.53%, guaranteed within 30 packs |
| Epic per item | 6.50% |
| Heirloom Shards | 0.045% per pack, guaranteed by pack 500 |
| AC to USD | 1,000 AC ≈ $10 |

Event packs draw one unowned item at random. The Godzilla event's mythic is one of its 35 items: it has a 0.045% chance in every pack and is guaranteed in the last one. The calculator's exact figures are checked against its simulation.

## Run locally

ES modules need a local server; opening `index.html` directly won't work.

```bash
git clone https://github.com/zeqlous/Pack-Opener.git
cd Pack-Opener
python -m http.server 8000   # then open http://localhost:8000
```

## Configuration

All odds, prices, events and calculator presets live in [`assets/js/config.js`](assets/js/config.js). To add an event, add an entry to `EVENTS` and a card to `CALC_PRESETS`.

```
assets/js/
  config.js        odds, prices, events, presets
  pitySystem.js    Apex Pack rolls
  eventSystem.js   collection-event packs
  calcMath.js      exact odds + Monte Carlo
  sounds.js        Web Audio sound effects
  effects.js       confetti, flashes, banners
  ui.js            tabs, settings, reels, dialogs
```

See [ROADMAP.md](ROADMAP.md) for what's next.

## Icon credits

- Interface icons and logo mark: [Material Symbols](https://fonts.google.com/icons) by Google, [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0)
- Event reward dagger: ["Plain dagger"](https://game-icons.net/1x1/lorc/plain-dagger.html) by Lorc, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), recoloured with an outline added and the background removed
- GitHub mark: [Simple Icons](https://simpleicons.org), CC0

## Disclaimer

Fan-made and not affiliated with or endorsed by Electronic Arts or Respawn Entertainment. Results are simulated. Real odds may differ.

## License

[MIT](LICENSE)
