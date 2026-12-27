# Printability for 3DPrinterOS

[Project walkthrough](https://printability.tech/) · [Source and hardware setup](https://github.com/franklin-yuan/printability)

## Load the extension

Open `chrome://extensions` in desktop Chrome and enable **Developer mode**. Choose **Load unpacked** and select this folder. Sign in to [3DPrinterOS](https://cloud.3dprinteros.com/#/printers) and refresh the Printers page.

## Find a machine

- **Find a printer** checks color and material on the same spool. **Show printer** minimizes the panel and outlines the original printer row. Reopen the panel and choose **Clear** to remove the outline.
- **Matching** shows the eligible machines, including busy machines. When a printer is running, open its Job Details to read the time left. The default estimate includes five minutes for part collection. Change this in **Settings**.
- **Browse files** searches the loaded file rows across printers. **Details** opens that file on the original page. Stored files are not a queue.
- **Settings** lets you mark a printer out of service, change recent-file and collection times, or enter manual filament data for machines without spool readings.

## Optional features

The Windows helper connects USB lights and live voice. Use **Connection settings** in the toolbar popup to pair it. The [setup guide](https://github.com/franklin-yuan/printability#optional-local-helper) covers the helper and gateway.

**Lights** use fixed module IDs 1–6. Each printer can have one assigned light. A closed physical switch overrides the dashboard and excludes the printer. If a module is offline, check it before relying on that printer.

**Voice** uses a paid xAI account. Starting a session sends audio and relevant printer and file data to xAI. Use **Stop** to end the connection. Printability can prepare a review. You always start prints from 3DPrinterOS.

## Troubleshooting

- **No panel.** Refresh the Printers page after loading or updating the extension. The panel stays hidden on unrelated pages.
- **No matches.** Clear the filters, check whether the dashboard has loaded the printer rows and check out-of-service flags. A manual entry is only used when the spool reader has no data.
- **Lights unavailable.** Check the USB port and connection code in the helper, then close other tabs that might be controlling the gateway.
- **Can't connect.** If the unpacked extension moved, verify its ID again in the helper. Never put an API key into Chrome’s connection-code field.
