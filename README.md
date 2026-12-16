<sub>[French version](README.fr.md)</sub>

# Geodrill

**Know where every region, province and big city is, in 167 countries.**

![A quick round: find US states on the map](docs/demo-en.gif)

## Try it

**[Play in your browser](https://svalbard211-source.github.io/geodrill/)**, or download the ZIP (green *Code* button) and double-click `index.html`. Nothing to install, works offline.

- Learn a whole country in a few short sessions, a handful of places at a time.
- It brings back what you are about to forget, on the right day.
- You learn from your mistakes: a wrong answer shows you where that place really is.
- Free, no account, no ads. Your progress stays on your device.

<p align="center"><img src="docs/phone-choice-en.png" alt="Multiple choice on the regions of Italy, on a phone" width="260"> <img src="docs/phone-dark-en.png" alt="The cities of Germany, dark theme" width="260"></p>

---

## Details

### What you can practise

Each country has its main divisions (states, regions, provinces…). Many also have a second level: French departments, Italian and Spanish provinces, Russian federal districts, Japanese regions… And most have their main cities, in three sets (essential, main, all).

- **Learn**: a few places are shown with their names, then you find them. A missed place comes back until you get it right three times. Short recaps, then a final test.
- **Practise**: find on the map, multiple choice, type the name, name them all, or just explore the map.
- **I already know some**: one quick round marks what you already know, so you can skip it.
- **Review**: one session for all your countries, at growing intervals (1 day, 3 days, a week, then more).

Typed answers accept the local, English and French names, with or without accents. One wrong letter is forgiven when you press Enter.

The interface is in English and French, with a light and a dark theme. Colours are chosen for colour-blind players, and every answer is also told in words.

### Your progress

It is saved in your browser. To keep a copy or move it to another device, use *Settings → Export progress*, then *Import progress* on the other side.

### Sources and licences

- Code: [MIT](LICENSE).
- Region shapes and names: [Natural Earth](https://www.naturalearthdata.com/), public domain.
- Cities: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: picked by population, reprojected, names merged with Natural Earth.
- Flags: [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons), MIT.
- Crimea and Sevastopol are shown in Ukraine, its internationally recognised border.

Full credits and the line to keep if you reuse the data: [ATTRIBUTIONS.md](ATTRIBUTIONS.md).

### Limits

- Natural Earth is not always up to date. Some countries show an older division, and the tab says so: Indonesia (33 provinces, before 2012), Norway (before 2018), Vietnam (before 2025), Kenya, Ghana, Kazakhstan, Nepal, Latvia, Italian provinces, and a few others.
- A few countries mix levels (Finland, New Zealand, Hungary and Ireland with their cities, North Macedonia).
- Tiny island states and countries with no useful division are left out (Kiribati, Maldives, Singapore…). Countries with fewer than 4 cities of 15,000 people have no cities tab (Iceland, Suriname…).
- City data is a GeoNames snapshot with 2020 populations. Capitals follow GeoNames: Israel and Malta have none marked (Valletta is too small for the list).
- Region names come from Natural Earth. A few wrong or cut names are fixed by hand; others may remain. Corrections are welcome.

### Rebuild the data

`data/` and `flags/` are generated and committed, so this is only needed to change them.

```sh
npm install
npm run build-data          # all countries
npm run build-data -- FR IT # only some
```

The script downloads Natural Earth at a pinned commit and always gives the same output. Editorial choices (second levels, group names, name fixes) are in `tools/config.mjs`.

### Tests

```sh
npm test
```

Unit tests, data checks, and an end-to-end run in headless Chrome on a phone and a computer size. Set `CHROME=/path/to/chrome` if Chrome is not found, or `SKIP_E2E=1` to skip it. `npm run screenshots` and `npm run demo-gif` (needs ffmpeg) remake the pictures above.

### Contributing

Issues and pull requests are welcome, especially fixes of names and divisions. Only openly licensed data, geography only, no tracking.
