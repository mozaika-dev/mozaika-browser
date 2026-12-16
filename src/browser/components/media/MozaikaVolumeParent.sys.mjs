/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaVolumeParent.sys.mjs
 *
 * Gecko JSWindowActorParent for Mozaika's Per-Tab Volume Mixer.
 * Bridges per-tab volume multipliers from MozaikaMediaManager to every frame
 * (including cross-origin iframes via `allFrames: true`) in the target tab.
 */

const ActorParentBase = globalThis.JSWindowActorParent || class {};

function clampVolume(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0, Math.min(1, n));
}

export class MozaikaVolumeParent extends ActorParentBase {
  receiveMessage(message) {
    const name = message?.name || "";
    if (name === "MozaikaVolume:RequestState") {
      try {
        const browserId = String(
          this.browsingContext?.browserId ??
            this.browsingContext?.top?.browserId ??
            ""
        );
        const sharedMap = Services?.ppmm?.sharedData?.get?.("mozaika:tabVolumes");
        const vol =
          browserId && sharedMap && typeof sharedMap[browserId] === "number"
            ? clampVolume(sharedMap[browserId])
            : 1;
        return { volume: vol };
      } catch (_) {
        return { volume: 1 };
      }
    }
    return null;
  }
}
