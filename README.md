# OVERDRIVE • Ground Run (Beta)

> **Beta Release** — This game is currently in **beta**.  
> Made by **tomiwebpro**.  
> Models used: **GPT 6.3 Astra** and **Gemini Helium** (from Google).  
> **[Download the latest Beta builds (Windows EXE & Android APK) →](https://github.com/TomiWebPro/overdrive-ground/releases/tag/beta)**

Lead your squad down an endless desert highway, collect recruits through positive gates, dodge Titan lanes and mortar strikes, equip specialist classes, and upgrade your army mid-run.

See [Game brief and controls.md](Game%20brief%20and%20controls.md) for the full gameplay guide, class stats, enemy guide, and keyboard/touch controls.

## Screenshots

### Desktop (`1280×720`)
![OVERDRIVE Ground Run desktop gameplay](docs/screenshots/desktop-gameplay.png)

### Mobile View (Bottom Upgrade Dock)
| Portrait (`390×844`) | Landscape (`844×390`) |
| :---: | :---: |
| <img src="docs/screenshots/mobile-portrait.png" alt="Mobile portrait gameplay with bottom-docked upgrade buttons" width="260" /> | <img src="docs/screenshots/mobile-landscape.png" alt="Mobile landscape gameplay with bottom-corner upgrade buttons" width="480" /> |

## Mobile Layout Update (Beta)
- In **mobile portrait** view, all upgrade buttons (**Full Upgrade**, **Gunner**, **Railgunner**, **Rocketeer**, **Guardian**, **Fire Rate**, **Damage**, **Armor**) are docked cleanly near the bottom of the screen for easier thumb reach.
- In **mobile landscape** view, **Full Upgrade** and the specialist class buttons are positioned along the bottom corners beside the stat upgrades.
- Squad framing and numbered lane badges adjust automatically so they stay clear of the bottom dock.

## Downloads (Beta)
Grab the latest builds from the **[`beta` GitHub Release](https://github.com/TomiWebPro/overdrive-ground/releases/tag/beta)**:
- **Windows**: [`Overdrive-Ground-beta.exe`](https://github.com/TomiWebPro/overdrive-ground/releases/download/beta/Overdrive-Ground-beta.exe) (~106 MB) — fully self-contained portable **Electron** desktop app embedding Chromium, WebGL 2, Web Audio, and all game files inside `app.asar` (no browser, installer, or external files required).
- **Android**: [`Overdrive-Ground-beta.apk`](https://github.com/TomiWebPro/overdrive-ground/releases/download/beta/Overdrive-Ground-beta.apk) (~782 KB) — standalone offline APK bundling all 14 game files (`1.25 MB` uncompressed, compressed to `~629 KB` inside the APK) with zero `INTERNET` permission. It uses Android's built-in Chromium WebView rather than bundling a duplicate browser engine, which is why the real standalone APK is under 1 MB.

### Run in a browser
No build step is required—open `index.html` directly in a browser with WebGL 2 support, or serve this folder locally:

```bash
python -m http.server 8123 --bind 127.0.0.1
```

Then visit `http://127.0.0.1:8123/`.

## Building from Source

### Windows EXE (`Overdrive-Ground-beta.exe`)
Requires Node.js and `npm` (installs Electron and `electron-builder` locally inside `packaging/windows`):

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\windows\build-windows.ps1
```

Outputs a standalone portable `dist\Overdrive-Ground-beta.exe` (~106 MB) with Chromium and the game bundled inside `app.asar`.

### Android APK (`Overdrive-Ground-beta.apk`)
Requires the Android SDK (`build-tools` + a `platforms/android-*` jar) and a JDK (`javac`, `keytool`), configured via `ANDROID_HOME` and `JAVA_HOME`:

```powershell
powershell -ExecutionPolicy Bypass -File .\packaging\android\build-android.ps1
```

Outputs `dist\Overdrive-Ground-beta.apk`. If no keystore is passed, the script creates a local debug/beta signing keystore under `build\android\` (git-ignored).

## Credits & Licenses
- Created by **tomiwebpro**
- Models used: **GPT 6.3 Astra** and **Gemini Helium** (from Google)
- Third-party libraries and fonts bundled in `assets/` retain their licenses (`LICENSE-three.txt`, `LICENSE-kanit.txt`, `LICENSE-barlow.txt`, `LICENSE-barlow-condensed.txt`).
