# Smart home (planned)

The Pi as the hub for the flat's lights: smart bulbs in several rooms and a smart plug, controlled locally from pi-cast (web app, TV, iPhone Shortcuts) with no cloud in the loop. **Status (2026-12-08): planned, nothing bought or built yet.** Decisions here come from talks with the user; open points are marked.

Hardware limits from DESIGN §4 still apply: a Pi 3 (1 GB RAM, 1.2 GHz since the power fix) that also plays video, so no Home Assistant or Zigbee stack next to pi-cast. The lights become part of pi-cast instead.

## 1. Hardware

- **Bulbs:** Action "LSC Smart Connect Smarte LED-Leuchtmittel" (art. 3208075), a set of 3 for 12,95 €: E27, 8 W, 700 lm, colour plus tunable white, dimmable, Wi-Fi (2.4 GHz only). Plan: two sets, six bulbs.
- **Smart plug** for the fairy lights in the hall: an LSC Smart Connect plug (same Tuya setup as the bulbs) or a Shelly Plug S (open local HTTP API, no key, sturdier; costs more). Not decided.
- **Buy one set first** and test local control from the Pi before buying the second (§2: some newer LSC models have quirks).

| Room | Lights |
|---|---|
| Living room | ceiling lamp, floor lamp (its own switch stays on) |
| Kitchen | 1 bulb |
| The user's room | 2 bulbs |
| Hall | 1 bulb (recommended over the bathroom, see §4), fairy lights on the smart plug |

The flatmate's room isn't part of it.

## 2. Local control (Tuya)

LSC Smart Connect devices are Tuya devices.

1. **Pair once** with the LSC Smart Connect or Tuya Smart / Smart Life app (2.4 GHz Wi-Fi).
2. **Get each device's `local_key` once** from the Tuya cloud: a free Tuya IoT developer account and tinytuya's setup wizard (`python -m tinytuya wizard`), which also scans the LAN for the devices' IPs and protocol versions.
3. **From then on the Pi talks to them directly** over the LAN (Tuya protocol, TCP 6668, encrypted with the local key), with the Python library tinytuya.
4. **Re-pairing or resetting a device gives it a new key**: get it again.
5. Optional: block the devices' internet access in the Fritzbox, so they only work locally.

Things to check on the first bulb: protocol version (3.3/3.4/3.5), the datapoints (on/off, mode, brightness, colour temperature, colour), the lowest brightness, how fast and how smoothly it changes (commands per second, built-in fades), and its power-on behaviour setting.

Keys are secrets: they go in `data/` (not in git), never in this repo.

## 3. Presence: who's home

Two people live in the flat, each with an iPhone. "Someone home" = at least one phone on the Wi-Fi; "away" = both gone. The router is a Fritzbox.

- **Each iPhone must keep a fixed address** on this network: Settings → Wi-Fi → (i) → Private Wi-Fi Address: **Fixed**, not Rotating. Both show up with private (locally administered) MACs, which is fine as long as they're fixed.
- **Arriving:** an iPhone Shortcuts automation "when joining Wi-Fi <network>" POSTs to the Pi. That's faster than waiting for the router to notice.
- **Leaving:** the Pi asks the Fritzbox which hosts are active (TR-064, needs a Fritzbox user for pi-cast), or pings the phones itself. iPhones drop off the Wi-Fi or stop answering pings while asleep, so "away" counts only after **10–15 minutes** without the phone.
- The phones are configured by MAC in the settings (not in git).

## 4. Rules (draft)

- **On when someone is home and it's dark.** Sunrise and sunset come from Open-Meteo, which `weather.js` already uses.
- **What someone turns off on purpose stays off** until the next arrival or the next evening.
- **The user's room follows only the user's phone**; Wi-Fi presence doesn't say which room anyone is in.
- **Leaving:** everything off once both are away.
- **Arriving after dark:** hall bulb and fairy lights on.
- **Fairy lights:** also on a schedule (on at sunset, off at a set time).
- **Daylight curve:** neutral to cool white by day, warm and dimmer in the evening, following the sun.
- **Wake-up light** (the user's room): 20–30 min before the alarm, from dim warm white up to bright neutral white. The alarm time per weekday is set in the web app (or maybe from an iPhone automation). Tuya bulbs may not dim very low, so the first step is "faintly on" rather than "nearly dark".

Running costs, at ~0.35 €/kWh with six 8 W bulbs: all at full brightness 14 h a day ≈ 245 kWh ≈ 85 € a year; only while home and dark (≈ 6 h) ≈ 37 €; dimmed to about half ≈ 20 €. Standby (0.3–0.5 W a bulb while "off") ≈ 7 € a year, whatever the rules.

## 5. The wall switch

A smart bulb only works while it has power, so the wall switch has to stay on.

1. **Off and on again as the fallback** (free): with the bulbs' power-on behaviour set to "on", flipping the switch off and on turns the light on even when it was turned off from the Pi, and works without the Pi or the Wi-Fi.
2. **A wireless button over a covered switch:** good buttons are mostly Zigbee (needs a USB stick and software on the Pi); battery Wi-Fi buttons from Tuya are usually cloud-only.
3. **A Shelly behind the switch** (e.g. Shelly 1 Mini in detached mode): the switch only tells pi-cast "toggle", and the lamp keeps its power. Cleanest, but it needs a neutral wire in the switch box and an electrician (230 V).

Plan: start with 1 plus the web app, the TV and Siri (a Shortcut that calls pi-cast's API, like "Send to Pi-Cast"); consider 3 if the switch gets annoying. The bathroom would suffer most from people using the switch, which is why the last bulb goes in the hall.

## 6. Living room reacts to playback

pi-cast knows what's playing, so the living room lights follow it. Only when it's dark and the lights were on; afterwards they return to the state from before. A web app setting turns it off.

| Event | Ceiling lamp | Floor lamp |
|---|---|---|
| Video starts (YouTube, Twitch) | fades out | ~10–15 % warm, or the thumbnail's main colour |
| Pause | up to ~40 % | brighter |
| Resume | back down | back down |
| Stop, end, TV off (CEC standby) | back to before | back to before |
| AirPlay music | dimmed | slowly cycles through the cover's colours, new per song |
| Radio | dimmed | the station tile's colour |
| Game night | normal | pi-cast's accent |

- The main colour comes from the thumbnail or cover pi-cast already fetches (`thumbnail.js`, `airplay.js`).
- **Not possible: real ambilight** (lights following the picture). Decoded frames go straight to a display plane in zero-copy mode, and reading them back would force the copy path that can't do 1080p (DESIGN §4.1). The bulbs also manage only a few commands a second.
- Maybe: a gentle pulse with music through the bulbs' music mode, if the first bulb has one and it's smooth enough locally. Try before promising.

## 7. Later: motion sensors

Per-room triggers (hall on when someone walks by, bathroom). The DIY version: an ESP32 with a PIR sensor (AM312 or HC-SR501) on a USB supply, posting to the Pi over Wi-Fi (ESPHome or a few lines of code). Ready-made battery Tuya motion sensors are usually cloud-only, so not those. Start with presence; add sensors where it's worth it.

## 8. In pi-cast (sketch, not designed yet)

- `bin/lights.py`: a long-running worker like `bin/twitch.py`, with tinytuya loaded; JSON lines over stdin/stdout (`status`, `set`, `scan`). CPU cost should be negligible.
- `src/lights.js`: devices, rooms, scenes, the rules (§4), fades in software if the bulbs have none; listens to `Playback`, `airplay.js`, `radio.js`, the party and CEC standby for §6.
- `src/presence.js`: Fritzbox TR-064 or ping, plus `POST /api/presence` for the Shortcut.
- Settings: devices (id, key, IP, room; in `data/`), phones, wake-up times, "lights react to playback".
- Web app: a lights section (rooms, on/off, brightness, white/colour), presence, wake-up light. Maybe a lights screen on the TV. **Show rendered designs first**, as for every visual change.
- Siri: Shortcuts calling `/api/lights/...`.

## 9. Open points

- Which plug for the fairy lights (LSC or Shelly).
- Hall or bathroom for the last bulb (recommended: hall).
- Whether the first LSC bulb works locally, and how well it dims and fades.
- A Fritzbox user for TR-064 presence, or ping only.
- Whether the flatmate wants their phone counted (it's needed for "away").
