# Attributions

Geodrill's code is under the MIT licence (see `LICENSE`). The generated data in `data/` and the flags in `flags/` come from the sources below.

| What | Source | Licence | Notes |
|---|---|---|---|
| Region shapes, region names (local, English, French, alternative names) | [Natural Earth](https://www.naturalearthdata.com/) 1:10m *Admin 1 – States, Provinces*, through the [nvkelso/natural-earth-vector](https://github.com/nvkelso/natural-earth-vector) repository, commit `ca96624a56bd078437bca8184e78163e5039ad19` | Public domain | Reprojected (Lambert azimuthal equal-area per country), simplified and dissolved by `tools/build-data.mjs`. Level-1 groups of FR, IT, ES, GB, PH, SI, LV, UG, MT, AZ, BF come from the Natural Earth `region` field. Russian federal districts, and a few units of China and India, are set by hand. A few wrong or cut names are fixed in `tools/config.mjs` (`FIX`). |
| Country names (English, French) and continents | Natural Earth 1:50m *Admin 0 – Countries* (same commit) | Public domain | |
| Cities: positions, populations, names | [GeoNames](https://www.geonames.org/) gazetteer, through the snapshot in the [`all-the-cities`](https://www.npmjs.com/package/all-the-cities) npm package (v3.1.0) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | **Modified**: only populated places (feature codes PPL, PPLA–PPLA5, PPLC, PPLG) with 15,000 inhabitants or more; positions reprojected; names merged with Natural Earth populated places. 2020 populations. Chosen by population only (biggest city of each region, then the next biggest, spaced out, plus a few isolated towns). If the official `cities15000.txt` is put in `tools/.cache/`, the build uses it instead. |
| Extra English, French and local-language city names | Natural Earth 1:10m *Populated Places* (same commit), matched to GeoNames by GeoNames id | Public domain | |
| Flags | [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) v1.6.20 | MIT (see `flags/LICENSE`) | |
| English and French names of a few groups of regions (e.g. Lombardia → Lombardy / Lombardie), name fixes | Written by this project (`tools/config.mjs`) | MIT, like the code | |

## Borders

Borders follow Natural Earth, with one exception: **Crimea and Sevastopol are shown as part of Ukraine**, its internationally recognised border (UN General Assembly resolution 68/262), as in Natural Earth's Ukrainian point-of-view data. Natural Earth's current default admin-1 and admin-0 files draw them in Russia. Showing a border is not a political statement by this project.

## Required credit line

If you reuse the data, keep this credit: *Region data: Natural Earth (public domain). City data: © GeoNames, CC BY 4.0, modified (selection, reprojection, names merged with Natural Earth). Flags: country-flag-icons (MIT).*

Each file in `data/c/` starts with a one-line comment that carries this credit.
