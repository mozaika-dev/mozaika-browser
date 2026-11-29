/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_task(async function test_mozaika_window_globals() {
  ok(window.gMozaikaSpatial, "gMozaikaSpatial is initialized on browser window");
  ok(window.gMozaikaTheme, "gMozaikaTheme is initialized on browser window");
  ok(window.gMozaikaDebloat, "gMozaikaDebloat is initialized on browser window");
  ok(window.gMozaikaBirdsEye, "gMozaikaBirdsEye is initialized on browser window");
  const { MozaikaMediaManager } = ChromeUtils.importESModule(
    "resource://mozaika/src/browser/components/media/MozaikaMediaManager.sys.mjs"
  );
  ok(MozaikaMediaManager, "MozaikaMediaManager ES module loads cleanly");
  ok(
    document.getElementById("mozaika-media-toolbar-btn"),
    "Toolbar Media Player button is registered and placed"
  );
});
