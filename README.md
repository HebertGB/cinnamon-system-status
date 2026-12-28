# System Status for Cinnamon

CPU, GPU and memory usage, with temperatures, on the panel of the [Cinnamon](https://github.com/linuxmint/cinnamon) desktop.
A compact two line format inspired by the macOS menu bar, with the details one click away.

<p align="center"><img src="system-status@hebert/screenshot.png" alt="System Status" width="420"></p>

On the panel:

![System Status on the panel](system-status@hebert/screenshots/panel.png)

## Features

- One applet for usage and temperatures, with a steady width that does not push its neighbours.
- Color only when it matters: orange and red at the temperatures you set.
- History of CPU, GPU and memory, and usage of each thread.
- Video memory, power and hotspot of AMD GPUs, temperature of NVMe drives, and fan speeds.
- Reads the kernel files directly and asynchronously, without starting other programs.

The **[user guide](system-status@hebert/README.md)** covers usage, settings, supported hardware and troubleshooting.

## Installation

```sh
git clone https://github.com/HebertGB/cinnamon-system-status.git
cd cinnamon-system-status
tools/install.sh
```

Then open **System Settings → Applets**, select **System Status** and add it to the panel. No compilation or administrator
password needed; the translations are installed if `gettext` is present. To update, run `git pull` and the script again.

To uninstall, remove the applet in **System Settings → Applets**.

## Compatibility

Developed and tested on Linux Mint 22.3 with Cinnamon 6.6.9 (X11), on horizontal panels. The code follows the module
rules of Cinnamon 6.8, but has not been tested on it.

GPU readings need an AMD card with the `amdgpu` driver. **NVIDIA and Intel GPUs are not supported**, and the GPU block is
hidden on those computers.

Available in English and Brazilian Portuguese. Numbers follow the system locale.

## Development

```sh
node --test tests/*.test.js   # logic, without Cinnamon
tests/nested.sh system-status@hebert tests/system-status.nested.js
```

`tests/nested.sh` runs the applet in a separate Cinnamon inside a window, with its own settings (it needs
`xserver-xephyr` and `gettext`). Applets run inside the desktop process, so a mistake can take the desktop down: test
there before installing.

The `system-status@hebert` folder follows the layout of the official
[cinnamon-spices-applets](https://github.com/linuxmint/cinnamon-spices-applets) repository.

Bug reports and translations are welcome. To translate, copy `system-status@hebert.pot` in `system-status@hebert/files/system-status@hebert/po/`
to `<language>.po`, translate it and open a pull request.

## See also

[Market Ticker](https://github.com/HebertGB/cinnamon-market-ticker): currencies, crypto and stocks, in the same style.

## Author and license

Hebert G. Barbosa · [hebertgb.tem@gmail.com](mailto:hebertgb.tem@gmail.com)

[GPL-3.0](LICENSE). Not affiliated with Apple or the Linux Mint team. macOS is a trademark of Apple Inc.
