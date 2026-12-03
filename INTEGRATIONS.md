# Personal activity integrations

The **Off duty** tab loads selected public data from a separate Cloudflare Worker.
No credentials belong in `src`, `index.html`, `hero.js`, or GitHub Pages assets.

## Current wiring

- Backend: `https://matthew-portfolio-activity.matthew-portfolio.workers.dev/v1/activity`
- Finals account: `Girbaud#8191`.
- Steam ID: `76561198145578413`, resolved from the owner's supplied profile
  `https://steamcommunity.com/id/TheBadAzzMatt/`. Profile visibility is public;
  game-details access verified through the deployed backend: 60 games returned
  on 2026-11-06. The API key is installed as an encrypted Worker secret.
- Spotify: public-only authorization and token refresh verified on November 12,
  2026. Eight owner-selected public playlists are configured in explicit order.
- Finals replacement key is installed and authenticated career/weapon responses
  are verified. The original unused key is revoked.
  The UI distinguishes disconnected, private,
  unavailable, and empty data instead of inventing statistics.

## Backend configuration

Set `STEAM_ID` (17-digit SteamID64) in `worker/wrangler.jsonc` and the public profile
link in `src/activity-config.js`. Supply these Worker secrets through Wrangler's
secret input, never command-line values or a checked-in file:

- `STEAM_API_KEY`
- `FINALS_API_KEY`
- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `SPOTIFY_REFRESH_TOKEN`

For Spotify, register `http://127.0.0.1:8888/callback` in the developer app, then run
`node scripts/authorize-spotify.mjs PRIVATE_INPUT_PATH PRIVATE_OUTPUT_PATH`.
The input is JSON with `client_id` and `client_secret`. Open
`http://127.0.0.1:8888/login` to authorize. The output is a private JSON file for
`wrangler secret bulk`; it must stay outside this repository. Authorization uses
state validation and PKCE. It requests public access only, not email, listening
history, playback control, or private playlists.

### Curated Spotify playlists

`SPOTIFY_OWNER_ID` is checked against each playlist's `owner.id`.
`SPOTIFY_PLAYLIST_IDS` is a comma-separated, ordered list in the Worker config;
only those IDs can be fetched and returned, and each must still be public and
owned by that account. The approved order is Matthew, Mood Junkie, Meticulous
Discordance, People Who Make Good Impressions Usually Suck, Truth, Shinshu,
Music To Rot To, and Tune In. The followed playlist In Tune is excluded.

The current Spotify API rejects `/me/playlists` without the private-playlist
scope, even though the intended display is public. This integration instead
fetches each approved `/playlists/{id}` with only ID, name, publication status,
owner, images and external links requested. That path was verified with the
actual public-only token; there is no private-library permission or enumeration.
Ownership data stays in the Worker; the browser receives only the curated name,
canonical playlist link and validated cover image metadata.

The home picker and Off duty gallery share a local catalog of those eight names,
links and original cover thumbnails. Visitors can browse them while the Worker
is unavailable. A successful refresh updates cards in place. If Spotify reports
new artwork, its card keeps the saved cover until the replacement loads.
[Cover identities](src/playlist-covers.js) · [Gallery updates](src/activity.js)

Each curated playlist has its own setting, lighting and frog outfit. Browsing
previews that world. Selecting a cover loads Spotify’s embed for that playlist.
The player reports when playback actually starts. Audio availability and track
length depend on Spotify, the browser and the listener’s account.
[Playlist worlds](src/playlist-themes.js) · [Player lifecycle](src/spotify-player.js)

The player can stay open while navigating sections. Collapse keeps playback;
Close stops it and restores the original colors. Reset colors preserves music.
Spotify's original white logo is retained in `assets/spotify-logo-white.svg`,
sourced from the public Spotify web player on November 12, 2026. The mark and
playlist artwork belong to their respective owners; they are not original
portfolio artwork. See [Spotify's design guidance](https://developer.spotify.com/documentation/design).

### Spotify authorization renewal

The app dashboard gives refresh tokens a **180-day lifetime**. Authorization was
completed November 12, 2026; renew before May 11, 2027, or earlier if Spotify
revokes the grant. Re-run the loopback helper into a new private output file,
verify the approved public playlists, then install that file with Wrangler's
secret bulk command. Never add credentials to git or pass their values as shell
arguments. The current confidential-client exchange uses state and PKCE with
Basic client authentication; both the real code exchange and refresh succeeded.

If the grant expires or is revoked, live metadata updates pause. The saved
playlist shelf and its public Spotify links stay available.
The deployment uses an encrypted refresh-token secret, not a mutable token
store; any replacement refresh token returned by Spotify must be installed
privately during renewal. See [Spotify's refresh-token lifecycle](https://developer.spotify.com/documentation/web-api/tutorials/refreshing-tokens).

## Data boundaries

Steam returns selected game names, playtime and library totals. Finals returns
an allowlist of career metrics and top weapon totals, keeping game modes separate.
Career field names were verified against an authenticated response: `kills`,
`deaths`, `revivesDone`, `roundsWon`, and `roundsPlayed`. Rounds won are labelled
explicitly; they are not presented as match wins. The untyped scorecards and
playtime fields are excluded.
No raw session tokens, teammates, private account data or editable privacy settings
are exposed by the public Worker. Personal Finals keys are more privileged than
this display needs; keep them server-side.

Successful provider responses are cached at the edge for 10 minutes. Failures are
cached for one minute. Providers fail independently. Requests have time and response
size limits; the fixed GET endpoint cannot proxy arbitrary URLs or account writes.
Rate limiting is 30 requests/minute/IP; CORS allows the portfolio origin.

Finals data requires visible Finals.ID credit and CC BY-NC-SA 4.0 attribution.
The helper app still renews Embark access; the personal API key doesn't replace it.
[Finals integration notes](FINALS_INTEGRATION_NOTES.md)

## Build and deploy

`npm ci`, `npm test`, `npm run build`, `npm run worker:check`.
`npm run worker:deploy` deploys the backend separately. GitHub Pages publishes only
`dist/`, excluding backend code, local tooling, and credentials.

The live portfolio is [vaunty.github.io](https://vaunty.github.io/). The separate [Cloudflare preview](https://matthew-portfolio-preview.matthew-portfolio.workers.dev/) can be deployed independently.
Run `npm run preview:deploy` to build and publish only `dist/` to that preview.
The backend allows both the production and preview origins; credentials remain
in the backend Worker. Preview deployment does not change GitHub Pages.

The guide keeps its latest answer on the same 3D bubble used for idle notes.
Typed questions, What to ask and follow-ups share that surface and its controls.
Native text and buttons provide keyboard access and a readable WebGL fallback;
there is no separate answer dialog or transcript.
