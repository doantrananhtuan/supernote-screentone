# The Screentone interface in a browser

Runs the real interface code from `source/native-note` on a mock Note (`source/stroke/mock.cjs`), so you can try it without a Supernote. `pen.js` is TonePen.java rewritten for the browser, so samples, preview and page look as they do on the device. `stub-rn.js` and `stub-sdk.js` stand in for React Native and sn-plugin-lib.

```sh
npm install
npx playwright install chromium        # or: export CHROME=/path/to/chrome
npm run build
npm run check
node shot.cjs panel '{"settings":{"percent":35}}' '[["tap","Tone 1"],["tap","More"]]'
```

- `panel.cjs WIDTH HEIGHT [page width, page height]` taps 69 choices in turn and checks that the panel opens and closes when it should, and that no text is cut off and no button overlaps another or leaves the screen. Sizes are in dp: an upright Nomad is 749 × 998, on its side 998 × 749.
- `shot.cjs` saves one picture after the given steps.
- Open `index.html` through a local web server to click around. With Shift held the mouse is the pen, without it a finger.

It says nothing about speed on the device and does not replace a test in the real Note app.
