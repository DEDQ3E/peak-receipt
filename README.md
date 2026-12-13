# Peak Receipt

**[Open Peak Receipt](https://peak-receipt.onrender.com/)** · [Live scanner](https://peak-receipt.onrender.com/scanner) · [Research](https://peak-receipt.onrender.com/research)

The free server may take a minute to wake up. While it starts, [explore the interactive study](https://dedq3e.github.io/peak-receipt/) · [Verification](https://github.com/DEDQ3E/peak-receipt/actions/workflows/verify.yml) · [Deploy the full app on Render](https://render.com/deploy?repo=https://github.com/DEDQ3E/peak-receipt)

The GitHub Pages edition is a frozen research publication with filters, observation details and CSV export. Select any pair, then choose **Inspect minute trades** to check the original pool, UTC minute and 5% price band in the live app. No wallet is needed to read the data.

Peak Receipt checks how much was sold near a one-minute price high in a single Solana liquidity pool. It is built for Long Tail's Analytics, Data & Media track.

Start with the **$SAD** example. The price rose 24.5% from open to high, but only $1.01 of $60.38 in sales traded within 5% of that high. Select **Verify the sale** to see the timestamp, price and Solana transaction. The shortcut uses the full minute, even during replay.

**Market pulse** checks up to six trending Solana pools every minute while the tab is visible. It flags absolute five-minute price changes of at least 3%, or five-minute volume of at least $1,000 and at least three times the average over the previous eleven five-minute intervals. That baseline is (hourly volume − five-minute volume) / 11. Missing or nonpositive baselines produce no volume flag. The rolling feed and the receipt use different windows. Selecting an event opens the highest recorded candle in the five closed minutes before the feed timestamp. These flags describe activity in the sampled pools only.

Wheel or pinch the chart to zoom time. Shift + wheel zooms price. Drag the axes to rescale or drag the plot to pan. With the chart focused, use + and − to zoom and 0 to reset. Gaps without a candle have no quoted price.

Market writers can investigate a single spike or open **Weekly rotation** for a publishable seven-day comparison. The weekly edition ranks three groups in a fixed six-token basket by change in share of circulating market cap. Expand a group for the daily trend and individual contributions. Copy a brief or four-post thread, download the PNG or embed the rolling edition. The dated link preserves the observation window. For links that readers can open, use the public deployment origin.

[Watch the 104-second captioned walkthrough](docs/demo.mp4)

![Live market desk and an archived investigation](docs/market-desk.png)
![Observed executions and their price-band receipt](docs/trade-receipt.png)
![Weekly edition with the leading sector expanded](docs/weekly-rotation.png)

![Follow-up prices at four horizons](docs/research.png)

## Reading a spike

Start with the $SAD minute and open Peak Score. One transaction accounted for all near-high volume in the selected minute. Switch to Pistacio with the same 5% band. Expand the chart to scrub the tape or replay at 1×, 5×, 10× or 30×. The chart and trade table follow the playhead. The headline describes the full minute.

Peak Score is a descriptive heuristic. With full coverage and nonzero sell volume, give 50 points times the near-high share, up to 25 points for transaction breadth and up to 25 for volume dispersion. Breadth is capped at ten transactions. Dispersion reaches its ceiling when no transaction accounts for more than 10%. One transaction gets no points for either component. No qualifying sales score zero. Counts are transactions, not unique traders. No current liquidity data or future price enters this score. The implementation is in `public/metrics.js`.

Open `/scanner?brief=1` to generate the last completed UTC day from five-minute candles for up to twelve currently trending Solana pools. The report is cached in process until the UTC date changes. Restarting the process may change the pool list. This costs up to 13 calls before retries. It produces a downloadable text report and a copyable summary. The scanner itself compares one-minute spikes over the last closed hour. The +15m window uses only exact closing observations.

Images in `public/marks` are linked to mint addresses and DEX identifiers in `public/catalog.js`. Pool identities and token artwork come from CoinGecko and GeckoTerminal. Exchange logos come from DefiLlama. The individual source URLs are included in the catalog. Logos belong to their respective owners. Rebuild with `node --env-file-if-exists=.env scripts/marks.mjs` after regenerating the study. Live searches use the base token included with the pool response. The UI shows an initial for a missing image.

## How much of a spike lasted?

Open /research. We screened 80 trending Solana pools across 47 complete UTC hours starting December 10, 2026 at 14:00 UTC. We reserved another hour for follow-up. For every pool-hour we took the largest one-minute high/open move of at least 2%. Of 1,394 candidates we selected the first 750 by ascending SHA-256 of pool:minute (base58 address, colon, Unix seconds). 64 pools contributed observations. All 750 were retrieved, including 61 retried after our local request ceiling.

643 events had complete reported trade pages with sell volume. For 507 of these an exact +15m closing price was also available. Compared with the selected high, median changes were **−2.8%** (near-high sell share under 10%, n=43), **−9.7%** (10% to under 50%, n=83) and **−1.9%** (at least 50%, n=381). The ordering is not monotonic. Repeated pools, missing minutes and selection from the trending list limit generalization. No causal inference or price predictions.

Each group uses the fraction of all sell dollars within 5% of the minute high. The study caps trades at two pages, so a later individual receipt with eight pages may be more complete. Export CSV includes fractional shares, percentage changes, Unix seconds and source links. A blank is missing. In the eight incomplete observations, trade totals and counts are withheld in the table and CSV. Open the live receipt for available lower bounds. To build a new rolling edition run npm run study with a key in a separate clone. This replaces public/study.json. Use npm run study -- --resume for missed trade requests. The bundled snapshot preserves this edition. The run used 1,229 upstream attempts including retry collection. Run npm run pages to produce the static research site.

## Reproduce the lead finding

At the default 5% band, the archived $SAD high was 24.5% above the minute open. One sell near that high accounted for $1.01 of $60.38 in sales. Pistacio rose 20.2% from open to high, with $624.40 of $1,016.51 in sales near its high. These trade legs describe two specific episodes. A quoted high alone says little about how much actually sold there.

1. Open Compare spikes, pin the current minute and choose Pistacio from the market browser.
2. Switch between 1%, 5% and 10%. Both samples are recalculated from executions using the same band. A comparison is session-local. Each row links to its individual receipt.
3. Inspect the trade table or select a price bin. Export CSV includes every matching leg in the replay up to its current position, including rows beyond the visible page.
4. Copy summary includes the UTC minute and source URL. The case link restores chart mode, pool, time and threshold.

## Run locally

Use Node.js 24 and npm. Run the following from the parent folder. Skip the first two commands if already in the repository.

```sh
git clone https://github.com/DEDQ3E/peak-receipt.git
cd peak-receipt
npm ci
npm start
```

Open http://127.0.0.1:4173. Two dated observations and the fallback weekly edition work without credentials. For current data, copy .env.example to .env before startup and set COINGECKO_API_KEY to a Pro key with access to historical pool trades and wallets. Alternatively set COINGECKO_KEY_FILE to the absolute path of a file containing one key. Never commit either file. Match PUBLIC_ORIGIN to your browser origin including the port.

Find a market or the / shortcut opens search, trending pools and archived cases. Select a bar in Where sellers traded to filter the trade tape to that price range. Start with $SAD and Pistacio. They show comparable high-to-open moves and sharply different dollar volumes sold near the highs. Try the band slider, select a candle in the price chart, and open a transaction from the tape. Paste a Solana **pool** address (or a GeckoTerminal pool link) to inspect recent candles. Set a UTC end time to inspect a historical window.

The price chart opens with executions grouped by second. History loads 1, 6 or 12 hours of pool candles. Arrows page through time. Archived examples cover 12 minutes and include pool creation times from CoinGecko pool metadata. Select 1m for minute candles. Choose **5m** to aggregate recorded minutes into UTC five-minute bars. The receipt always covers one minute. Hover a five-minute bar to inspect its OHLC and peak minute. Scroll over the plot to zoom time, scroll on the price axis to scale prices, or drag either axis. Drag a zoomed plot to pan. Double-click or choose **Reset axes** to fit the data.

## Investigate a new market

Start with /scanner. It ranks up to 12 trending pools by their strongest minute relative to that minute’s open. The homepage instead checks the highest absolute price in the first trending pool. Both use a rolling 60-minute window. Switch between trades and 1m, 5m, 15m or 1h candles. Daily history shows up to 1,000 available closed days. Choose a UTC session or the pool launch to inspect individual minutes. Missing candles are left empty. For a newly launched pool, the first 12-hour window ends at the latest closed minute if earlier.

Peak autopsy counts unique transaction signatures and distinct seconds with qualifying sales. The largest transaction share combines its qualifying legs. The sensitivity line excludes flagged legs at the same price cutoff. Follow-up returns are 100 × (later minute close / selected high − 1). Share studio exports square and landscape cards. Watchlist price alerts operate in an open, visible tab only. Alerts reset on reload. No background push service is used.

## How CoinGecko API is used

- [Pool OHLCV](https://docs.coingecko.com/reference/pool-ohlcv-contract-address) supplies one-minute candles and identifies the pool's base token.
- [Trades within time range](https://docs.coingecko.com/reference/pool-trades-contract-address-range) supplies individual swap legs and their USD execution prices, values, timestamps and transaction signatures. The backend follows cursors and deduplicates by trade ID. It renders partial totals as lower bounds if the page ceiling is reached or a trade cannot be parsed.
- Saved cases are small time-bounded snapshots of real API responses, normalized by the same code as live data. Each retains its capture timestamp. Run `npm run capture` with an Analyst key to re-fetch those exact episodes.

| CoinGecko Pro API route | Use |
| --- | --- |
| `/coins/{id}/market_chart/range` | Eight daily USD market caps for each basket member. The series uses complete UTC midnights. Missing observations prevent publishing that edition. |
| `/onchain/networks/solana/trending_pools` | Six trending pools on the homepage and up to twelve on the scanner. |
| `/onchain/search/pools?network=solana` | Find a pool by token name or ticker. |
| `/onchain/networks/solana/pools/multi/{addresses}` | Batch quotes for watched pools. |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | Locate minute highs in a selected pool. |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` | Historical daily closes and UTC session selection. |
| `/onchain/networks/solana/tokens/{mint}/pools` | Compare up to three other pools with the same base token at the original USD threshold. |
| `/onchain/networks/solana/pools/{pool}/trades/range` | Measure executed sell volume against the selected high. |

The weekly report at `/weekly` uses global circulating market caps of six Solana ecosystem projects. Its categories are editorial and its denominator covers only the basket. Use `/weekly?end=YYYY-MM-DD` for a dated edition or `/embed/weekly` for an embeddable latest edition. The default end is yesterday at 00:00 UTC. Historical links query the named date. A saved December 8 edition is bundled for offline use and labeled when served. The key stays on the server.

## How Solana is used

All candles and swaps come from Solana DEX pools. Direction is inferred from which side of the swap contains the base token. A sell counts when its CoinGecko USD price is at least the minute high less the selected percentage. The half-open UTC window starts at the selected candle and ends 60 seconds later. Each row links to the source Solana transaction. A transaction can contain more than one swap leg. Flagged swaps are labeled.

The numbers describe recorded executions in the selected pool and minute. The tool does not forecast executable size or infer trader identity from swaps.

## Release scope and provenance

This entry targets Analytics, Data & Media only. There was no prior Git history in the supplied directory. The first local snapshot on December 12 already included spike receipts, historical charts, comparison, watchlists and the weekly edition. The public release is a new snapshot without private local Git author email history. The separate December 12 research flow adds a 750-event field study, a rolling scanner, signature concentration, cross-pool comparison, four follow-up horizons, daily history, replay speed controls, share studio, browser watch alerts, an hourly finding for the top trending pool, sensitivity readouts, current holder and liquidity context, read-only portfolio checks, saved reports, change since visit, a tour, source-linked method checks, API status and dynamic share cards. No claim is made about when the baseline was first written.

## Operations

Pool metadata and token holder counts use /onchain/networks/solana/pools/{address} and /onchain/networks/solana/tokens/{mint}/info. Portfolio checks use /onchain/wallets/{address}/balances filtered to Solana, 20 per page. EUR uses the SOL price ratio from /simple/price. See /method for assumptions and /status for a trending probe and process counters.

One cold front page typically costs 12 upstream requests (6 weekly, 2 context, 1 trending, 1 candle history, 1 later window and 1 trade page). Eight trade pages raise that to 19. A scanner refresh costs up to 109 attempts before retries every five minutes on demand, usually 25. Daily history costs one request. A venue check costs up to 28 before retries. A continuously visible page costs roughly 3 to 10 calls per minute before retries, or 4,320 to 14,400 per day without interaction. Shared responses cache for 60 seconds. Weekly editions are retained in memory. Search costs one call, profiles add one quote call per 20 pools per refresh. Each 429 can retry once. Timeout is 8 seconds per attempt. Limits are 420 attempts per minute per process and 120 requests per minute per direct client IP. A reverse proxy can share this IP across visitors. For a 500,000-call allowance monitor key usage separately. There is no monthly hard stop.

The Render blueprint uses the free Docker service and RENDER_EXTERNAL_URL. Enter the key only in the secret field. Free Render instances sleep when idle and lose local SQLite records on restarts. Do not rely on free hosting for durable signed watchlists. Keep device copies. For production persistence deploy one Node 24 instance with npm ci --omit=dev and npm start or build the supplied Dockerfile. Bind HOST=0.0.0.0 behind HTTPS. Inject the API key at runtime. Set PUBLIC_ORIGIN to the HTTPS origin and mount persistent writable storage at /data in Docker. Back up profiles.sqlite. Verify the origin and dynamic OG image before publishing.

## Checks

With the app running locally, set QA_ORIGIN to its URL and run `node scripts/terminal.mjs`. This extra browser check requires live CoinGecko access. It covers the daily brief, downloads, search identities, replay, chart expansion, the study ranking and filter reset. The fixture suite below works without live API credentials.


Run npm ci in a Git clone. Install Chrome on Windows or run npx playwright install --with-deps chromium on Linux. Run npm run verify for ESLint, JS type checks on the calculation and data modules, production staging, pattern-based secret checks on files and reachable Git history, Node tests and fixture-based Playwright with axe. Run npm run verify:live with credentials and PUBLIC_URL set to the HTTPS deployment. Without PUBLIC_URL the local live checks run first and the command exits with code 2. See [the demo script](docs/story.md).

Run `node --test` or `npm test` to check price-band arithmetic, timestamps, data normalization and pagination, both snapshots, and the HTTP entry points.

Run `npm run verify:controls` for the detailed interaction audit. Chrome exercises the market desk, keyboard search, alerts, profile, simulated wallet, scanner, research and publication controls using test data. The row test then expands and collapses every study entry in both the server and static editions. Reports in `dist/ui-checks/` group repeated controls by action. Set `QA_OUT` to keep reports outside the build folder. This test uses an ephemeral signing key and requires no wallet extension.

## Wallet profile and watched markets

Use Node.js 22.13 or later. Choose Watch market to save a pool in this browser. My profile shows saved markets, their prices and 24-hour changes. Sign in with a Solana wallet to use a watchlist across devices. The profile lets you copy your device markets into the signed-in watchlist. A single-use message signature verifies the public address. This operation is free. Signed markets are stored in SQLite and survive only as long as that database. Quotes and 24-hour changes refresh once a minute while the profile is visible.

For HTTPS hosting set PUBLIC_ORIGIN to the exact public origin (without a trailing slash) and PROFILE_DB to a persistent writable database path. Sessions expire after 24 hours or a server restart. Sign back in with the same wallet to retrieve saved markets.

Wallet discovery uses the locally bundled @wallet-standard/app 1.1.1 SDK (wallet-standard.LICENSE). Sign-in requires standard:connect and solana:signMessage. The watchlist has no application-level count limit; price requests are batched.
