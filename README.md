# Printability

**Find a free 3D printer with the right filament. Follow the light to the machine.**

[See the walkthrough](https://printability.tech/) · [Download the Chrome extension](https://printability.tech/printability-extension.zip) · [HackGT 13 project](https://devpost.com/software/printability)

At Georgia Tech’s Invention Studio, the printer dashboard can tell you a machine’s name. Finding it in a wall of identical printers is another problem. We built a Chrome extension that connects 3DPrinterOS to wireless lights mounted on the racks.

![Two rows of printers with status modules on the shelves at the Invention Studio](printability-farm.webp)

## What happens when you ask for blue PLA?

1. **Check the spool.** The extension looks for blue PLA on a single loaded spool. A printer with red PLA and blue PETG won’t match.
2. **Check availability.** Idle machines come first. When a matching printer is busy, the extension can read time remaining from an open Job Details window and add time for part collection. Missing times stay unknown.
3. **Find the machine.** Choose **Show printer** to highlight its row on the original dashboard. If a light is assigned and online, it flashes for about 12 seconds.
4. **Check the printer in person.** Verify the plate, nozzle and filament. You start the job in 3DPrinterOS. Printability can prepare a review but cannot start, pause or cancel a print.

<p>
  <img src="panel-ready.png" width="300" alt="Blue PLA is available on Crane">
  <img src="panel-wait.png" width="300" alt="Red PLA on Heron has a 28 minute estimated wait">
</p>

*Extension screenshots with sample data. The [website](https://printability.tech/) works without a login or any hardware.*

## Extension setup

1. [Download the extension ZIP](https://printability.tech/printability-extension.zip) and extract it to a permanent folder. If you cloned this repository, use [`extension/`](extension/) instead.
2. Open `chrome://extensions` on desktop Chrome and enable **Developer mode**.
3. Select **Load unpacked** and choose the folder containing `manifest.json`.
4. Sign in to [3DPrinterOS](https://cloud.3dprinteros.com/#/printers) and refresh the Printers page. The Printability panel appears on the right.
5. Choose a material and color in **Find a printer**. **Matching** lists eligible printers. **Browse files** searches the filenames and printer names on the page.

Search works without a helper, hardware or API key. After an update, reload the extension in Chrome and refresh the dashboard. See the [extension guide](extension/README.md) for troubleshooting.

## Optional local helper

Use the helper for lights or live voice. It runs on Windows with Python 3 and Tkinter and listens on `127.0.0.1:8765`.

1. Download or clone the [full repository](https://github.com/franklin-yuan/printability/archive/refs/heads/main.zip) and extract it.
2. Open `helper/Start Printability.vbs`. If the launcher cannot find Python, run `python helper/printy_helper.py` from the repository root.
3. In the Chrome extension popup, open **Connection settings** and copy the extension ID.
4. Paste it into **Connection** in the helper. Choose **Save connection**, then **Copy connection code**.
5. Paste the code in Chrome and choose **Test and save connection**. Leave the helper open.

### Wireless lights

Follow the [firmware and wiring guide](firmware/README.md) before connecting hardware. The ESP32-S3 gateway relays status over ESP-NOW to as many as six ESP32-C3 modules. Each has a fixed ID, eight WS2812 LEDs and a switch. Closing the switch turns the strip red and removes the printer from recommendations.

Open **USB lights** in the helper, select the S3 port and choose **Connect**. In Printability’s dashboard **Settings**, enable **Use status lights** and assign printers. Only one tab can control the gateway at a time.

| Strip | Meaning |
| --- | --- |
| Green | Idle or finished. Check for a part on the plate. |
| Blue | Printing, heating or preparing |
| Amber | Paused |
| Red | Fault or out-of-service switch |
| Purple | Offline, unknown or missing updates |
| Off | No unique printer assigned |
| Flashing in the current status color | Selected printer |

### Live voice and privacy

Add an xAI API key to the Windows helper only if you want live voice. Choose **Open voice panel**, review the disclosure and start explicitly. Sessions use your paid xAI account. **Stop** ends the connection. Muting only disables the microphone.

The extension reads the loaded dashboard. Printer names, filenames, audio and tool results can go to xAI during a voice session. The helper stores connection settings using Windows DPAPI and requests short-lived voice credentials. The long-lived key stays in the helper. Basic matching, file search and lights make no paid API calls.

## Architecture

```mermaid
flowchart LR
    Dashboard[3DPrinterOS dashboard] --> Extension[Chrome extension]
    Extension <--> Helper[Local Python helper]
    Helper <-->|USB serial| Gateway[ESP32-S3]
    Gateway <-->|ESP-NOW| Modules[Light and switch modules]
    Helper -->|Short-lived credential| Voice[Browser voice panel]
    Voice <-->|Audio and tool results| Provider[xAI]
```

- [Dashboard reader](extension/source.js) parses rendered status fields, filament swatches and existing file rows.
- [Matching rules](extension/logic.js) handle availability, single-spool matching and light commands.
- [File browser](extension/printer-grid.js) opens on demand and leaves the dashboard controls in place.
- [Helper](helper/) includes the local HTTP bridge, USB transport and Windows interface. PySerial 3.5 is bundled.
- [Website](index.html) is a static case study. [GitHub Pages](.github/workflows/pages.yml) packages the extension directly from the published revision.

### Prototype limits

The extension can only see what 3DPrinterOS has rendered. Hidden files, unknown status, renamed controls or stale data may affect results. Color names are approximate. A filament match does not establish slice compatibility or how much material remains. The displayed wait does not predict future jobs. ESP-NOW uses unencrypted broadcast packets, so use the hardware in a trusted lab.

### Local simulator

The [original simulator](demo/) is a local development tool with sample data. From the repository root run `python -m http.server 8000 --bind 127.0.0.1` and visit [the simulator](http://127.0.0.1:8000/demo/). The public `/demo/` URL redirects to the photo walkthrough.

For local hardware, pair with the helper connection code. The helper’s **Simulator** tab can allow code-free access for a trusted local server at `127.0.0.1:8000` or `localhost:8000`. This also allows requests for paid voice sessions if a key is configured. Turn it off after presenting.

### Verification

Run `node --test tests/rules.test.cjs` with Node 20 or later. For offline browser checks, install Playwright and Chromium or set `BROWSER_CHANNEL=msedge` to use an installed Edge. Then run these from the repository root.

```sh
node tests/site.cjs
node tests/browser.cjs
node tests/install.cjs
```

The browser fixtures use sample data and isolated profiles. They do not confirm compatibility with a particular signed-in dashboard, physical installation or paid voice service. The local HTML preview needs the generated download alongside it. From a clean checkout, run `git archive --format=zip --output=printability-extension.zip HEAD:extension` to generate it.
