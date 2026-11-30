# ElevenTune

**English** · [Tiếng Việt](README.vi.md)

A Windows app for USB-C dongles running **JA11 firmware**: 5-band parametric EQ, AutoEQ, A/B preference tuning,
hardware volume, mic and UAC mode. Compatible with FiiO JA11 firmware (USB `2972:0102`) — genuine JA11 dongles and
KT02H20 dongles cross-flashed with JA11 firmware.

> Independent project, not affiliated with FiiO/JadeAudio. ElevenTune **never** flashes firmware and ships no firmware or flashing tools.

![Equalizer](docs/images/eq.png)

<table>
  <tr>
    <td><img src="docs/images/autoeq.png" alt="autoeq"></td>
    <td><img src="docs/images/presets.png" alt="presets"></td>
  </tr>
  <tr>
    <td align="center"><b>AutoEQ</b> — AutoEq database, Harman or any-headphone targets</td>
    <td align="center"><b>Presets</b> — save, import, share, switch from the tray</td>
  </tr>
  <tr>
    <td><img src="docs/images/taste.png" alt="taste"></td>
    <td><img src="docs/images/taste-done.png" alt="taste-done"></td>
  </tr>
  <tr>
    <td align="center"><b>Personal EQ</b> — 9 rounds of A/B listening</td>
    <td align="center"><b>Personal EQ</b> — your EQ, ready to use or save</td>
  </tr>
  <tr>
    <td><img src="docs/images/device.png" alt="device"></td>
    <td><img src="docs/images/settings.png" alt="settings"></td>
  </tr>
  <tr>
    <td align="center"><b>Device</b> — hardware volume, mic, UAC, firmware info</td>
    <td align="center"><b>Settings</b> — language, start with Windows, developer mode</td>
  </tr>
</table>

## Download

Go to [**Releases**](https://github.com/Shinchan0911/ElevenTune/releases), download `ElevenTune_x.y.z_x64-setup.exe` and run it.

- Windows 10/11, 64-bit. WebView2 is built into Windows 11; on Windows 10 the installer fetches it if missing.
- The installer is not code-signed yet, so SmartScreen may show "Windows protected your PC" — click **More info → Run anyway**.

## Features

- **Equalizer** — 5 PEQ bands (peak, low/high shelf, low/high pass), drag on the graph, undo/redo, A/B compare, clip protection.
  Changes are heard instantly (RAM); press **Save to DAC** to keep them after unplugging.
- **Presets** — save your own, import AutoEQ / Equalizer APO / JSON files, share via a code, switch instantly from the tray menu.
- **AutoEQ** — pick your headphones from the [AutoEq](https://github.com/jaakkopasanen/AutoEq) database (~8,800 measurements)
  or load your own CSV, choose a target (Harman, diffuse field… or another headphone), fine-tune bass/treble/tilt/smoothing,
  get 5 PEQ bands.
- **Preference tuning** — 9 rounds of A/B listening; the app builds an EQ that suits your ears.
- **Device** — hardware volume, mic, UAC 1.0/2.0, firmware info; stays in sync with the DAC automatically.
- **Now playing** — what's playing on your PC (Spotify, Apple Music, YouTube…), media controls and an L/R level meter.
- Start with Windows (hidden in the tray or with the window), minimize to tray, single instance.
  Quitting the app returns the DAC to the EQ it had before.
- English and Vietnamese UI — adding a language is just one JSON file (see below).

## Safety

- Never flashes firmware and never sends boot/flash commands.
- Never raises the volume on its own; every value is clamped to the device limits before it is sent.
- Mic and UAC changes always ask for confirmation. Untested firmware versions open in read-only mode.
- Devices that are not running JA11 firmware receive no commands at all.

## Build from source

Requires Node 22+, Rust stable, Visual Studio Build Tools (C++) and WebView2.

```powershell
npm install
npm run tauri dev      # development build
npm run tauri build    # installer in src-tauri/target/release/bundle/nsis/
npm run check          # type check
npm test               # TypeScript tests
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

No dongle? Run `npm run dev`, open http://localhost:5173 and call `__etMock()` in the console to use the simulated device
(dev builds only). `?demo=eq|presets|device|autoeq&lang=en` opens a page with sample data — that's how the screenshots are made.

### Project layout

```
src/
  transport/  HID: Tauri (desktop) / WebHID (web)
  drivers/    JA11 driver (frames, EQ encoding), simulated device
  dsp/        biquads, frequency response, AutoEQ, A/B preference tuning
  presets/    formats, storage, share codes
  i18n/lang/  language files (JSON)
  ui/         state + Svelte 5 UI
src-tauri/    Rust: hidapi, tray, start with Windows, Windows Media / WASAPI
docs/         JA11 protocol notes, manual test guide
```

### Adding a language

Copy `src/i18n/lang/en.json` to `<code>.json` (e.g. `ja.json`), set `"_name"`, translate the strings and keep the
`{placeholders}`. The app picks it up automatically; `npm test` checks that no key is missing.

## Contributing

Bug reports and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). For device issues, enable
**Settings → Developer mode → HID Logger**, export the log and attach it to the issue.

## License and credits

ElevenTune is released under the [MIT License](LICENSE). Third-party notices: [NOTICE](NOTICE).

- The JA11 protocol is based on [devicePEQ](https://github.com/jeromeof/devicePEQ) (0BSD), with reference to
  [ja11-eq](https://github.com/faxesystem/ja11-eq), [ja11-config](https://github.com/Ircama/ja11-config) and
  [Contour](https://github.com/Chronosauros/contour).
- AutoEQ data is downloaded on demand from the [AutoEq](https://github.com/jaakkopasanen/AutoEq) project (MIT); no measurement
  data is bundled. Measurements belong to their authors (oratory1990, crinacle, Rtings…).
- Preference-tuning sample track: "Funkorama" by Kevin MacLeod ([incompetech.com](https://incompetech.com)), CC BY 4.0, streamed.

"FiiO", "JadeAudio", "JA11" and "KTMicro" are trademarks of their respective owners and are mentioned only to describe compatibility.
