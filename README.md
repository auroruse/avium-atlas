# Avium Atlas

The map and the statistics of the world built for [Avium](https://www.nationstates.net/page=dispatch/id=1815726). Leaflet.js with tiled layers, zero backend.

**[Live App](https://auroruse.github.io/avium-atlas/)** | **[Discord](https://discord.gg/zVhxZXFea4)**

## Features

### Map
- 6000x6000px base map served as 256px tiles for fast loading at any zoom
- National borders and rivers as toggleable overlay layers
- Apple Maps-style frosted glass UI controls
- Smooth half-step zoom (0.5 increments) with hierarchical city rendering

### Cities
- 1700+ cities with population-tiered markers and labels
- Collision-aware label placement with spatial indexing
- Cities appear progressively as you zoom in (5M+ first, then 1M+, then all)
- Click any city for an info panel showing population, GDP PPP, per capita, rankings, and IRL parallel
- City banner images: drop `CityName.png`/`.jpg` into `src/assets/cities/` (diacritics optional) and it appears atop the city card, then run `node scripts/optimize-banners.mjs` to downscale it
- Talopedia links and overview blurbs per city, listed in `src/data/talopedia.ts`
- Nation panels with urban/rural population split, aggregate stats, and a jump to that nation's cities
- Bottom sheet with search, a sortable all-cities browser, a nation index with aggregate stats, shareable view/city/nation permalinks, and a multi-point distance measure tool
- Accent-insensitive search, with arrow-key navigation through results

### T.O.E.S.
- The Talonian Office of Enumeration and Statistics (T.O.E.S.): the Atlas's spreadsheet half, one sheet per table (Nations, Cities)
- Readable by everyone; the Cities and Nations buttons open it. Sort and filter any column, search, download a sheet as TSV
- Click a city or nation to go to it on the map

### Developer Mode
- Append `?dev` to the URL. The rail switches between Map (City Placer, Label Placer) and T.O.E.S.; Save and Reset cover both
- City Placer: every city by nation, unplaced first; Place arms the next map click; dots drag for small moves
- Label Placer: names grouped by type; Place, drag, type, size or span, and the zoom range each name shows at
- T.O.E.S. edit mode: select, drag and resize rows and columns, type to edit, paste blocks from Google Sheets, undo, bold, italic, alignment, number formats and conditional formatting; Save writes straight to `src/data/toes/`

## Data
- `src/data/toes/` is the data: `sheets.json` (sheets, columns, dropdown presets) and one TSV per sheet, each row with a permanent id and plain values. `<sheet>.format.json` holds its formatting
- `src/data/places.json` is where each city stands, by its T.O.E.S. id; `labels.json` and `stations.json` hold the names and stations
- `nations.tsv`, `cities.tsv`, `cities.json` and `coordinates.tsv` are written from those by `scripts/toes.mjs` on every save and build (`npm run exports` by hand). Never edit them: the Talopedia, the Anthology, the season preview and the football engine read them as they are
