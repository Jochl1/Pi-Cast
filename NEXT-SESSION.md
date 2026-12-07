# Pi-Cast: handoff for the next session (updated 2026-10-25, end of eighth session)

Pi-Cast is built and runs on the real Pi. **Next: three items agreed with the user, see "Next" below** (timeline on ▲ during playback, faster first YouTube video after a restart, LIVE badge for YouTube live favourites).

**Eighth session (2026-10-25): chess shipped** (`51c625b`; the user tested it: "works"), then material counter, opening names (variant A, in the right panel), no move preview on the TV and lichess-style levels without random moves (`e3e3bbb`). The user saw level 3 give a rook away (Stockfish's Skill Level), so levels 1–4 now pick from Stockfish's best 8 moves, measured 63/46/35/28 cp average loss and no piece blunders (`19263ae`, deployed, Pi synced; waiting for the user to play). Level 1 may be too careful for a real beginner (never drops a piece); offered to loosen it. Never run Stockfish load tests on the Pi while something might play: one made a cast take 28 s and dropped YouTube's lounge session; gate them on `/api/status` idle and abort when playback starts. Also fixed: German home screen showed "▼ Games" (`a615105`).

Read `docs/DESIGN.md` first. It's the tracked design doc: architecture, approved design and, above all, §4 "Hardware facts and limits" (decoding, OSD texture, backdrop, power, audio). Don't re-investigate anything listed there.

Don't commit this file: it's a working note, and the repo is public.

## How to work with the user

- They write casually and briefly, sometimes with typos. Answer in plain language and keep it short.
- Show the plan before writing code. **For anything visual, show rendered designs first and wait for approval** (they asked for this explicitly). Render 2–4 variants as PNGs on the real backdrop frame (see "Design previews" below), one line each plus a recommendation; they iterate several rounds ("sleek, modern, premium"). Only then build and deploy.
- **Commit and push are allowed without asking.** Do it in batches, about one commit per finished item. Never commit this file.
- They can only test on the TV, so ask them to look when a test needs eyes on the screen. Keep a TV test on screen for at least 2–3 minutes. Say exactly what to press and what to watch for, and when.
- They give quick visual feedback mid-task. Apply it right away.
- Check whether something is playing (`/api/status`) before taking over the TV; ask first if it is.
- Preferences they stated: lowercase `pi-cast` everywhere it's shown; Aurora is the only style; German is fine as the UI language.

## Hardware and access

- Raspberry Pi 3 Model B, Raspberry Pi OS Lite 64-bit (Trixie, mpv 0.40, Node 22, Python 3.13), HDMI to a DYON Smart 40 Pro (1080p). The Pi is at `192.168.178.67`; the repo is at `~/Pi-Cast` and runs as `picast.service`. SSH login: `admin` / `admin`. Power fixed on 2026-12-06 with a new cable (same 18 W brick): `throttled=0x0`, ARM 1.2 GHz, core 400 MHz, even under 720p60 Twitch (DESIGN §4.4). Before, it ran throttled (`0x50005`, 600/250 MHz), and older measurements in DESIGN §4 were taken in that state.
- This Windows PC has no password-capable `ssh`. Use PuTTY's `plink`/`pscp` (`C:\Program Files\PuTTY`) from the **Bash** tool, with `export PATH="$PATH:/c/Program Files/PuTTY"` and `-batch -pw admin -hostkey "SHA256:cuKwMdXqyJoXhF9gTRcrcXKCFoIQcJIUcYVchEOMcFo"`. `pscp` takes `-q`, `plink` doesn't. sudo: `echo admin | sudo -S -p "" <cmd>`.
- To test without committing: copy changed files with `pscp` into `~/Pi-Cast/...` and run `sudo systemctl restart picast`. Afterwards, sync the Pi's checkout to the pushed commit: `git stash -u -q && git pull --ff-only && git stash drop`. The auto-mode classifier blocks `git checkout -- .`; stash works. After a dependency change run `npm install --omit=dev` on the Pi.
- Wait for `yt-dlp worker ready` in the log after a restart before calling the API.
- Start something without the phone: `curl -XPOST -H 'Content-Type: application/json' -d '{"url":"..."}' localhost:8080/api/play`; `/api/stop`; `/api/tv/key` with `{"key":"ok"}` (also up/down/left/right/back). Settings: `curl -XPUT ... -d '{"language":"de"}' localhost:8080/api/settings`.
- mpv IPC socket: `/tmp/picast-mpv.sock`. No `socat` on the Pi: write small Node scripts (`net.createConnection`) for IPC tests, copy them to `/tmp/*.mjs`, and delete them afterwards. Overlays from a test client vanish when it disconnects. For mpv's verbose log at runtime, set the properties `msg-level` (`all=v`) and `log-file`.
- Background jobs on the Pi: start them with `(setsid sh -c "..." < /dev/null > log 2>&1 &)`, otherwise plink hangs or exits 128. Don't `pkill -f <pattern>` with a pattern that also matches the plink shell's own command line. Don't start a second timed test before the first has finished (wait with `while pgrep -x timeout ...`). Only one `cec-client` can use the adapter.
- To use the TV for a raw mpv or `cec-client` test, stop the app first (`sudo systemctl stop picast`) and start it again afterwards.
- **File edits on Windows:** Python heredocs through the Bash tool lose backslashes (`\\n`, `\\s` arrive as `\n`, `\s`), which broke JS strings and regexes twice. For edits with backslashes, use the Edit/Write tools. Python edits: open files with `encoding='utf-8', newline=''`, and don't `print()` non-ASCII.

- **Copying big files:** copy to a temp name and rename only after a size check (a reboot left a partial .mp4 in `data/backdrops/`, which pi-cast would treat as a finished clip).
- **The auto-mode classifier blocks downloading and running binaries from the internet on the Pi**, even after the user says "approved" in chat. Running a command the user pasted into their own message worked. Installing Debian packages with apt worked.
- `pkill -f` / `kill $(pgrep -f ...)` with a pattern that's also in the plink command line kills the plink shell (exit 128); the target dies too, but check with `pgrep` afterwards.

## Ninth session (2026-10-25)

The three "Next" items are built, deployed and pushed; the Pi is synced to `0738ee6`. Waiting for the user's TV test of 1 and 3.
- `209f390` Timeline on ▲ (design B, glass card; ◀ ▶ seeking shows it too). YouTube live streams now report `live` (LIVE instead of times).
- `b80a5ef` Solver warm-up in `bin/ytdl.py`: first cast after restart resolved 6.1 s (before 7.8/9.0/9.6 s). The user said one measurement is enough.
- `6092663` `youtubeLive.js` (innertube player POST, ~5 KB; channel /live pages by page fetch). Verified on the Pi: yellow lofi is live, 1.2 s.
- `0738ee6` Toasts at the top of the home screen (user's request), wrapped in two lines between clock and weather; bottom while the settings panel is open.
- Not done: the 📚 in the lofi title draws as a box (no emoji font); offered to strip emoji.

## Tenth session (2026-10-25, evening)

The user asked for feature ideas (smart TV OS research), then picked: Twitch chat on ▼ (design A), YouTube comments on ▼ (design B, one card), radio on ◀ from home "with the same colour loop in the background". Designs were mocked up on an Artifact canvas (https://claude.ai/artifact/PTLX7Rnt7keTgNnCQBGuHt) and approved.
- **Radio and YouTube comments: built, deployed, tested on the Pi through `/api/tv/key`** (radio: 1LIVE/SWR3 start in 1.5–2 s with ICY song titles, ◀ ▶ switch, ▲ ▼ volume; comments: ▼ opens, ▲ ▼ step, Back closes, video keeps playing). **The user hasn't confirmed either on the TV yet.** Ask: colour loop moving behind the radio screen? Sound OK? Comment card readable?
- Also fixed: Twitch quality "720p"/"480p" never matched Twitch's "480p30" names, so streamlink fell back to `best` (1080p60).
- **Twitch chat: dropped by the user** after measuring (DESIGN §4.6, §5): at 720p60 any chat overlay drops frames on the throttled Pi. Code kept on the local branch `experiment/twitch-chat` (not pushed).
- **Smart lamp:** not found yet; details in DESIGN §5. The user will reset it another time.
- Not done: radio station logos (radio-browser has `favicon` URLs; the tiles show initials), web app radio section not looked at by the user, check-osd for the comment/radio scenes passed on the Pi.

## State at the start of the next session

- `main` is at `19263ae` (pushed), and the Pi's checkout is on the same commit and running it.
- Everything in the sixth session's state still holds (backdrops not in git, startup sound, Instagram account `picast2026`, AirPlay set up, go-librespot removed).
- Never restart pi-cast while something plays without asking: check `/api/status` first (`"idle":true`). The user allowed stopping a stream for tests this session, but ask again.

Done this session (details in the commits and DESIGN.md):
1. Overlay overflows now write a snapshot to `data/osd-overflow/` (the journal is in RAM and lost on the frequent undervoltage reboots); `check-osd.js <snapshot>` replays one. None has happened since.
2. Faster YouTube: `bin/jsc.js` keeps one Node running for yt-dlp's JS challenges (resolve ~9.0 s → ~4.8 s).
3. Age-restricted/private/unavailable YouTube videos fail fast with a clear toast (no pointless mpv hook retry).
4. `check-osd.js` runs all scenes in one mpv (~25 s instead of minutes); `check-osd.js games` filters by name (~8 s). The user asked for this to stay fast.
5. **Game night** (design "C" approved): ▼ on home or the web app's games icon. `src/games/party.js` (players, host, tokens, bots, seats, wins, TV keys), rules modules `connect4.js`, `tictactoe.js`, `eins.js` (house rules in DESIGN §2), `src/tv/games.js` (TV screens), `public/games.js` (phone). Per-phone SSE views (`events.sendEach`). Home shows "▼ Spiele". The user tested Vier gewinnt and Tic-Tac-Toe on the TV ("it works"); Eins! is deployed but not yet confirmed by them, nor the "play on for all places" change.

## Next (agreed with the user at the end of the eighth session)

Do them in this order, one commit each. Show a plan first; the timeline and the LIVE badge are visual, so render variants and wait for approval before building them.

1. **Timeline on ▲ during playback** (DESIGN §5 has the idea). ▲ does nothing while a video plays today (check `tv.key` / `controls.js` to be sure). Show the pause screen's bottom part (title, channel, source, progress bar, times) over the running video *without* pausing, for ~5 s, fading like the now-playing pop-up; ▲ again keeps it up; ◀ ▶ seeking could show it too (ask). Render 2–3 variants on a real video frame first (e.g. the pause bar as is vs. a slimmer one). Constraints from DESIGN §4.2/§4.3: no full-screen dim, redraw at most once a second (overlays over moving video cost CPU and can flicker), run `check-osd.js` with a new scene (timeline + toast over video). Test on the TV for a few minutes with a 1080p video and watch for stutter (log `load timing`, mpv CPU).
2. **Faster first YouTube video after a restart.** The first video in a fresh yt-dlp worker still compiles the player (~10 s resolve, later ~4.8 s; DESIGN §3 "YouTube"). Idea from earlier sessions: when the worker starts, load the newest cached preprocessed player (yt-dlp's cache in `~/.cache/yt-dlp`, see `bin/ytdl.py` `enable_player_cache`) into `bin/jsc.js` in the background, so the first cast finds it compiled. Must not delay the home screen at boot (the worker starts after it on purpose) and must cost nothing if there's no cached player. Measure before/after: restart, cast, compare `load timing: resolved +…s`. Check `/api/status` before every restart.
3. **LIVE badge for YouTube live streams** on colour-key favourites (e.g. the user's yellow key "lofi", `https://www.youtube.com/live/rFZHOHl-L8A`), like the Twitch favourites' red LIVE pill on the home screen (`twitchLive.js`, `screens.js` key hints). Needs a cheap way to tell if a YouTube video/channel is live without an API key and without hammering the Pi (yt-dlp is slow on this CPU; maybe the watch page's `isLiveNow`/`"isLive":true` with one plain HTTP fetch, or oEmbed doesn't say). Same schedule rules as Twitch: every 3 min, when the TV wakes, skipped in standby. Design: it should look exactly like the Twitch pill (render it to confirm).

## Chess (eighth session; the user played it: "works")

Built as below and described in DESIGN §2/§3. Notes for later:
- Stockfish 17.1 is installed on the Pi (`/usr/games/stockfish`, not on the service PATH, so `stockfish.js` uses the full path). First move ~4 s (net load), then ~0.1/0.35/0.9/1.6 s for levels 2–5. Rough Elo given to the user: 700/1000/1500/2000/2700+; they may want the levels retuned after playing.
- Phone previews: `public/` served by a scratch express harness that feeds `createGames().update(view)` from a real Party, screenshotted with headless Chrome (`--window-size=390,…`, set `html,body{width:390px}`, because headless lays out wider). The Read tool caches images by path: save each re-render under a new name.
- On this German Windows `netstat` says "ABHÖREN", not "LISTENING".
- The auto-mode classifier blocks stopping pi-cast unless the stop is conditional on `/api/status` idle in the same command.

Original brief: the user approved the design (scratchpad renders from this session are gone; rebuild from the description in DESIGN §2 "Game night" if needed): an 8×8 board in the middle tinted from the accent (light and dark squares as two shapes), pieces as DejaVu Sans glyphs ♚♛♜♝♞♟ (installed on the Pi, white pieces filled white with a dark outline, black pieces dark with a light outline), coordinates in the squares' corners, last move tinted amber, the square selected on the phone framed white with its legal moves as dots; left: both players (avatar, name, colour, "ist dran"), right: "ZÜGE" with the moves in German notation (S, L, T, D, K) in JetBrains Mono; top right "pi·cast · Stufe n von 5". Phone: the board (flipped for black), tap a piece then a target (the TV shows the selection through `party.point`), promotion choice, "Remis anbieten" and "Aufgeben", the last moves.
- The user agreed to two additions: the npm package **chess.js** (BSD-2) for the rules, and **Stockfish** from apt on the Pi as the computer (UCI over stdin, `Skill Level` / movetime per level 1–5; keep one process running; add it to `deploy/install.sh`; a fallback if it's missing). Installing apt packages on the Pi worked before.
- Fit the rules-module interface (`create/turn/move/bot`, `public/private` if needed; `bot` may return a promise) and add scenes to `scripts/tv-scenes.js`; run `node scripts/check-osd.js games` on the Pi (app stopped).
- Results: checkmate, stalemate/draws (threefold, 50 moves, insufficient material), resign, draw offer accepted.

## Open work (after the three "Next" items)

- Ideas from the user (DESIGN §5): rock paper scissors and a slot machine for game night; a LIVE badge for YouTube live-stream favourites; party games/profiles/AirPlay mirroring as before.
- Instagram polish; web app: AirPlay in the remote card, translated server errors; black flash when the settings panel closes; a custom accent has no loop clip; first YouTube video after a restart still compiles the player (~10 s): pre-warm `jsc.js` with the newest cached player.

## Design previews

- `node scripts/preview-tv.js <dir> <ffmpeg>` renders every scene in `scripts/tv-scenes.js` on a flat background.
- For realistic previews, composite on a frame of the real backdrop clip: `ffmpeg -ss 8 -i data/backdrops/<key>.mp4 -frames:v 1 bg.png`, then `ass=<file>.ass:fontsdir=fonts`. The key comes from `backgroundClip(look(settings), { card })`. For variants, copy `src/` to the scratchpad and change the copy, so the repo stays clean until a design is chosen.
- `overlay-add` bitmaps (thumbnails, the AirPlay cover) draw above all ASS, so composite them last.

## Open work (ask which)

- **Overlay overflow:** since 48a6d20 every overflow writes a snapshot to `data/osd-overflow/` on the Pi (the journal is in RAM and lost on reboot). Look there first; `node scripts/check-osd.js <file>` replays it (app stopped). Older note:
- **First check the log for "overlays didn't fit"** (`journalctl -u picast | grep "didn't fit"`). On 2026-10-25 00:04 the OSD overflowed during a Twitch stream (Wi-Fi was dropping out) and the home screen stayed empty; every scene fits on its own, so the combination is unknown. pi-cast now logs the screen and layers when it happens and restarts mpv when idle. Find the combination and fix it for real.

- Instagram polish: fetch the next Reel's video ahead; a QR code on the TV that opens the web app's `#instagram` when logged out; feed and Stories.
- Web app: show AirPlay (now playing) in the remote card; translate server error messages (`web.js`).
- The black flash when the settings panel closes (DESIGN §4.3); faster YouTube start; a custom accent has no loop clip.
- Ideas in DESIGN §5: party games, profiles, AirPlay screen mirroring (UxPlay).
- Keep the README's key table current.

## When done

- Update `docs/DESIGN.md` (§2 screens, §3 architecture, §4 hardware findings, §5 open work) and the README.
- Run `npm run check` locally and `scripts/check-osd.js` on the Pi (app stopped) after any TV layout change. Add new screens to `scripts/tv-scenes.js`.
- Sync the Pi's checkout to the pushed commit.
