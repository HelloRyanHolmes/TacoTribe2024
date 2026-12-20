# Dapp performance

The original artwork is retained. Serve WebP derivatives and a fast-start H.264 MiniMart loop from public/fast/v1. Use a new version directory and update the cache rule when replacing files. The mobile and reduced-motion layouts skip the video. Shared public Polygon reads are separate from wallet signing. Stake reads only the selected collection.

## Release checks

- Production build and 15 tests passed. Local production preview returned all eight routes and all 113 checked assets, including byte-range video playback support.
- FFprobe confirmed 1280 x 720, 20 fps, 264 frames and 13.2 seconds. The 85.84 MB GIF becomes a 4.75 MB loop with a 190 KB poster. Staking selectors retain alpha and total 203 KB.
- Verified read-only Polygon calls for five supplies, eight staking methods, raffle data and MiniMart listings. No wallet transactions tested.
- Check production responses after deployment. An optional JS type scan flagged an existing undeclared success variable in the unused hard-staking approval helper. No changes to that path.

## Mobile wallet review

- Tested all eight routes with a local read-only connector at 320 x 568, 390 x 844 and 844 x 390. Also checked staking at 430 x 932 and the quantity dialog at 568 x 320. No horizontal overflow after fixes.
- Used large sample POL and GUAC balances and fixture holdings/listings alongside public Polygon data. Checked mobile navigation, account modal, stake filters, quantity adjustment, ticket dialog and card layouts. No private wallet or signed transaction tests.
- Added mobile layouts, touch controls, account fallback, selected-connector signing checks and a second endpoint for failed public contract reads only. The isolated preview was excluded from the production build.
