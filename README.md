# Screentone for Supernote

Manga-style halftone shading for your Supernote notes. Loop an area with the pen, lift, and it fills with tone.

![The same sketch before and after adding tone](images/before-after.jpg)

**[Download Screentone 1.8.2](https://github.com/doantrananhtuan/supernote-screentone/raw/main/download/Screentone-1.8.2.snplg)** (`.snplg`, 0.7 MB)

<img src="images/sample.png" width="640" alt="A sketch of simple shapes shaded with Dots, Hatch, Cross, Grain and Waves">

Dots, Hatch, Cross, Grain and Waves on one page, drawn on a Supernote Nomad.

## What it does

- **Loop to fill.** Draw around an area and lift the pen. The outline closes by itself.
- **Five patterns, nine densities.** Dots, Hatch, Cross, Grain and Waves, from 3 % to 80 % ink.
- **Fades.** One side (eight directions), Band or Center, with a button that swaps light and dark.
- **Four inks.** Black, dark gray, light gray and white. White puts light back on top of a dark tone.
- **Three sizes.** 2 mm, 1 mm or 0.65 mm between dots or lines, plus optional noise for a rougher look.
- **Five tones in the toolbar.** Tap one to switch. Tap it again to change it.
- **Lighten and Erase.** Brush a tone lighter, or loop around it to remove it. Your pen lines stay.
- **On its own layer.** Tones are saved as ordinary pen strokes on a layer named "Tone C", so your drawing is not touched.

<img src="images/panel.png" width="480" alt="The Screentone panel: patterns, densities and fades">

![All five patterns with each fade](images/patterns.png)

## Install

1. Download [Screentone-1.8.2.snplg](https://github.com/doantrananhtuan/supernote-screentone/raw/main/download/Screentone-1.8.2.snplg). Keep the `.snplg` extension.
2. Copy it to the **MyStyle** folder on your Supernote, by USB or through Supernote Partner.
3. Close any open note. On the device, go to **Settings → Apps → Plugins**, choose **Add plugin** and pick the file.
4. Turn on **Screentone** and allow it to read and change files. It needs this to add strokes to your note.
5. Open a Standard note. If the Screentone button is not in the toolbar, tap **… → Settings → Preferences → Toolbar → Main Toolbar → Add More Tools → Plugins**, then **+** next to Screentone.

## Use

1. Tap **Screentone** in the Note toolbar. It opens on top of your page.
2. Pick one of the five tones, or tap the active one to change its pattern, density and fade. **More** holds size, ink, noise and angle.
3. Loop an area with the pen and lift. You can start the next loop while the last one is saving.
4. Tap **Done** to go back to Note.

**Undo** in the plugin takes back the last action only.

## Good to know

- **Devices.** Tested on a Supernote Nomad. It is meant to work on the Manta too, but has not been tried there yet. If you have a Manta, please [tell me how it goes](../../issues).
- **Try it on a spare page first,** and back up notes you care about.
- **Large areas take time to save.** Filling about 7,000 dots in one go took around 20 seconds on a Nomad. The tone shows on the page before that.
- **Stretching or rotating a tone with the Lasso** can turn some of its strokes into ordinary ink for Screentone. They stay on the page, but Lighten and Erase will skip them. Moving is fine.
- **After an update,** the Screentone button is often missing from the toolbar. Add it again as in step 5 of [Install](#install). Your tones are kept.

## Feedback

Found a bug or have an idea? Open an [issue](../../issues) with your device model, firmware version and, if you can, a photo of the page.

## Source code

The plugin is written in JavaScript (React Native) and Java. You can build it yourself and try the interface in a browser, without a Supernote.

- [How to build it](docs/BUILD.md)
- [How it works, and where the time goes](docs/DEVELOPMENT.md)
- [The interface in a browser](tools/browser/README.md)

Every dot and line is a real pen stroke that Note has to store one by one, which is why large areas take time. If you have an idea for making that faster, I would love to hear it.

## Author

Designed by Doan Tran Anh Tuan, built with the help of several AI tools.

Screentone is an independent project and is not affiliated with Ratta or Supernote.

## License

Copyright (C) 2026 Doan Tran Anh Tuan

The code is free software under the [GNU General Public License, version 3](LICENSE). You may use, change and share it. If you share a changed version, keep this copyright notice, say that you changed it, and publish its source under the same license.

The drawings and photos in `images/` are my own artwork and are not covered by it. The installer also contains [third-party code](THIRD-PARTY-NOTICES.txt), all under MIT.
