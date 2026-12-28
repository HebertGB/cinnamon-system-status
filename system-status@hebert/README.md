# System Status

CPU, GPU and memory usage, with temperatures, in a compact two line format inspired by the macOS menu bar. It replaces
separate usage and temperature applets with one, and a click opens the details.

![System Status](screenshot.png)

## Features

- **Compact and steady**: a small caption above each value. The width stays practically the same as the values change,
  so the neighbours do not move.
- **Color only when it matters**: temperatures turn orange and then red at the limits you set; memory, at 85% and 95%.
- **CPU**: usage history, a bar for each thread, load averages and package temperature.
- **GPU** (AMD): usage history, video memory, power and temperatures, including the hotspot.
- **Memory**: history, used and total, and swap when in use.
- **Sensors**: temperature of each NVMe drive and speed of each spinning fan.
- **Light**: reads the kernel files directly and asynchronously. It starts no other programs, and reads the details
  only while the menu is open.

## Usage

| Action | Result |
|---|---|
| Hover | Summary, with the amount of memory in use |
| Click | Details, with the history of the last 90 readings (3 minutes by default) |
| Click → **Open System Monitor** | Opens GNOME System Monitor |
| Right click → **Show on panel** | Shows or hides CPU, GPU, memory and temperatures |

## Settings

Right click → **Configure…**

| Setting | Default |
|---|---|
| Show CPU, GPU, memory and temperatures on panel | All on |
| Refresh every | 2 seconds |
| Temperature shown in orange from | 80 °C |
| Temperature shown in red from | 95 °C |

## Supported hardware

| Reading | Source |
|---|---|
| CPU and memory usage | Any computer |
| CPU temperature | Intel (`coretemp`) and AMD (`k10temp`, `zenpower`) |
| GPU | AMD, with the `amdgpu` driver. With two, the one with more video memory is shown |
| Drives | NVMe |
| Fans | Those that the kernel reports; some motherboards need an extra kernel module |

Tested on an Intel Core i9-12900H with a Radeon RX 5500; the AMD processor readings have not been tested yet.

**NVIDIA and Intel GPUs are not supported**: their drivers do not offer the usage in the same way. The GPU block is
hidden on those computers.

Motherboard temperatures are left out on purpose, because many boards report values from sensors that are not connected.

## Troubleshooting

- **A dash instead of a value**: the sensor did not answer. Check whether `sensors` (package `lm-sensors`) shows it.
- **Something wrong?** Details are in `~/.xsession-errors`; look for `system-status@hebert`.

## Requirements

Tested on Cinnamon 6.6 (Linux Mint 22.3), on horizontal panels. No extra packages. The shortcut to the system monitor
uses `gnome-system-monitor`, which Linux Mint already includes.

Available in English and Brazilian Portuguese. Numbers follow the system locale.
