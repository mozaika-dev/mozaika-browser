/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Mozaika Mini Wallpaper Engine
 *
 * Lightweight, extensible live wallpaper canvas engine mounted behind the
 * Mozaika Home shell. Features natural photographic multi-layer Snowfall with
 * real inertia/drag physics, spatial gust turbulence, optical motion-blur
 * stretch, cursor wake, and an extensible effect registry.
 */

export const WALLPAPER_EFFECTS = Object.freeze([
  Object.freeze({
    id: "none",
    label: "Off",
    subtitle: "Static wallpaper",
  }),
  Object.freeze({
    id: "snowfall",
    label: "Snowfall",
    subtitle: "Layered winter snow",
  }),
]);

export const WALLPAPER_EFFECT_INTENSITIES = Object.freeze([
  Object.freeze({ id: "light", label: "Light" }),
  Object.freeze({ id: "medium", label: "Medium" }),
  Object.freeze({ id: "heavy", label: "Heavy" }),
  Object.freeze({ id: "storm", label: "Blizzard" }),
]);

export const WALLPAPER_EFFECT_SIZES = Object.freeze([
  Object.freeze({ id: "small", label: "Small" }),
  Object.freeze({ id: "medium", label: "Medium" }),
  Object.freeze({ id: "large", label: "Big" }),
]);

export const WALLPAPER_EFFECT_WINDS = Object.freeze([
  Object.freeze({ id: "calm", label: "Calm" }),
  Object.freeze({ id: "breeze", label: "Breeze" }),
  Object.freeze({ id: "gust", label: "Gust" }),
  Object.freeze({ id: "storm", label: "Storm" }),
]);

const VALID_EFFECT_IDS = new Set(WALLPAPER_EFFECTS.map((e) => e.id));
const VALID_INTENSITIES = new Set(WALLPAPER_EFFECT_INTENSITIES.map((i) => i.id));
const VALID_SIZES = new Set(WALLPAPER_EFFECT_SIZES.map((s) => s.id));
const VALID_WINDS = new Set(WALLPAPER_EFFECT_WINDS.map((w) => w.id));

export function normalizeWallpaperEffectConfig(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rawEffect = String(src.effect ?? src.wallpaperEffect ?? "none")
    .trim()
    .toLowerCase();
  const rawIntensity = String(src.intensity ?? src.wallpaperEffectIntensity ?? "medium")
    .trim()
    .toLowerCase();
  const rawSize = String(src.size ?? src.wallpaperEffectSize ?? "medium")
    .trim()
    .toLowerCase();
  const rawWind = String(src.wind ?? src.wallpaperEffectWind ?? "breeze")
    .trim()
    .toLowerCase();

  return {
    effect: VALID_EFFECT_IDS.has(rawEffect) ? rawEffect : "none",
    intensity: VALID_INTENSITIES.has(rawIntensity) ? rawIntensity : "medium",
    size: VALID_SIZES.has(rawSize) ? rawSize : "medium",
    wind: VALID_WINDS.has(rawWind) ? rawWind : "breeze",
  };
}

const SNOW_INTENSITY_PROFILES = Object.freeze({
  light: Object.freeze({ baseCount: 112, minCount: 64, maxCount: 185, speedScale: 0.88 }),
  medium: Object.freeze({ baseCount: 245, minCount: 140, maxCount: 380, speedScale: 1.0 }),
  heavy: Object.freeze({ baseCount: 450, minCount: 265, maxCount: 660, speedScale: 1.15 }),
  storm: Object.freeze({ baseCount: 760, minCount: 460, maxCount: 1050, speedScale: 1.38 }),
});

const SNOW_SIZE_PROFILES = Object.freeze({
  small: Object.freeze({ radiusScale: 0.72, speedFactor: 0.92 }),
  medium: Object.freeze({ radiusScale: 1.02, speedFactor: 1.0 }),
  large: Object.freeze({ radiusScale: 1.52, speedFactor: 1.1 }),
});

const SNOW_WIND_PROFILES = Object.freeze({
  calm: Object.freeze({
    baseDrift: 3,
    gustAmp: 8,
    turbulence: 12,
    updraft: 5,
    swayScale: 0.78,
    pointerScale: 0.55,
    streakSpeed: 999,
  }),
  breeze: Object.freeze({
    baseDrift: 26,
    gustAmp: 22,
    turbulence: 24,
    updraft: 10,
    swayScale: 1.0,
    pointerScale: 0.9,
    streakSpeed: 210,
  }),
  gust: Object.freeze({
    baseDrift: 74,
    gustAmp: 58,
    turbulence: 48,
    updraft: 18,
    swayScale: 1.25,
    pointerScale: 1.15,
    streakSpeed: 125,
  }),
  storm: Object.freeze({
    baseDrift: 158,
    gustAmp: 108,
    turbulence: 92,
    updraft: 32,
    swayScale: 1.5,
    pointerScale: 1.35,
    streakSpeed: 88,
  }),
});

// 4 optical depth planes for realistic atmospheric perspective & camera depth-of-field:
// - deepFar: tiny distant atmospheric snow dust
// - far: crisp fine background snow
// - mid: main visible drifting snow & subtle soft puffs
// - near: larger soft out-of-focus foreground lens bokeh snow
const SNOW_LAYERS = Object.freeze([
  Object.freeze({
    id: "deepFar",
    depthGroup: "far",
    weight: 0.24,
    radiusMin: 0.8,
    radiusMax: 1.45,
    speedMin: 12,
    speedMax: 24,
    alphaMin: 0.18,
    alphaMax: 0.36,
    swayAmpMin: 4,
    swayAmpMax: 11,
    swayFreqMin: 0.4,
    swayFreqMax: 0.85,
    windFactor: 0.34,
    dragMin: 3.4,
    dragMax: 4.8,
    sprites: ["far"],
  }),
  Object.freeze({
    id: "far",
    depthGroup: "far",
    weight: 0.3,
    radiusMin: 1.35,
    radiusMax: 2.35,
    speedMin: 22,
    speedMax: 40,
    alphaMin: 0.3,
    alphaMax: 0.56,
    swayAmpMin: 7,
    swayAmpMax: 16,
    swayFreqMin: 0.5,
    swayFreqMax: 1.05,
    windFactor: 0.58,
    dragMin: 2.6,
    dragMax: 3.8,
    sprites: ["far", "mid"],
  }),
  Object.freeze({
    id: "mid",
    depthGroup: "mid",
    weight: 0.33,
    radiusMin: 2.3,
    radiusMax: 4.4,
    speedMin: 38,
    speedMax: 72,
    alphaMin: 0.54,
    alphaMax: 0.88,
    swayAmpMin: 12,
    swayAmpMax: 28,
    swayFreqMin: 0.65,
    swayFreqMax: 1.38,
    windFactor: 0.98,
    dragMin: 1.9,
    dragMax: 2.9,
    sprites: ["mid", "mid", "fluffA", "fluffB"],
  }),
  Object.freeze({
    id: "near",
    depthGroup: "near",
    weight: 0.13,
    radiusMin: 5.2,
    radiusMax: 10.6,
    speedMin: 74,
    speedMax: 132,
    alphaMin: 0.2,
    alphaMax: 0.46,
    swayAmpMin: 18,
    swayAmpMax: 38,
    swayFreqMin: 0.48,
    swayFreqMax: 1.0,
    windFactor: 1.48,
    dragMin: 1.35,
    dragMax: 2.1,
    sprites: ["bokeh", "bokeh", "fluffB"],
  }),
]);

function randRange(min, max, rng = Math.random) {
  return min + rng() * (max - min);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function pickSnowLayer(rng = Math.random) {
  const r = rng();
  let acc = 0;
  for (const layer of SNOW_LAYERS) {
    acc += layer.weight;
    if (r <= acc) return layer;
  }
  return SNOW_LAYERS[2];
}

function createOffscreenSprite(doc, size, drawFn) {
  if (!doc || typeof doc.createElement !== "function") return null;
  try {
    const c = doc.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext?.("2d");
    if (!g) return null;
    drawFn(g, size);
    return c;
  } catch (_) {
    return null;
  }
}

/**
 * Draws a subtle organic multi-puff snow flake (soft Gaussian lobes, never geometric clipart).
 */
function drawSoftPuffSprite(g, size, lobes, isDark) {
  const cx = size / 2;
  const cy = size / 2;
  const scale = size * 0.5;

  for (const [ox, oy, r, strength] of lobes) {
    const px = cx + ox * scale;
    const py = cy + oy * scale;
    const pr = r * scale;
    const grad = g.createRadialGradient(px, py, 0, px, py, pr);
    if (isDark) {
      grad.addColorStop(0, `rgba(255, 255, 255, ${clamp(strength, 0, 1)})`);
      grad.addColorStop(0.42, `rgba(245, 250, 255, ${clamp(strength * 0.78, 0, 1)})`);
      grad.addColorStop(0.76, `rgba(220, 236, 255, ${clamp(strength * 0.24, 0, 1)})`);
      grad.addColorStop(1, "rgba(220, 236, 255, 0)");
    } else {
      grad.addColorStop(0, `rgba(255, 255, 255, ${clamp(strength, 0, 1)})`);
      grad.addColorStop(0.48, `rgba(246, 250, 255, ${clamp(strength * 0.82, 0, 1)})`);
      grad.addColorStop(0.8, `rgba(108, 134, 172, ${clamp(strength * 0.22, 0, 1)})`);
      grad.addColorStop(1, "rgba(108, 134, 172, 0)");
    }
    g.fillStyle = grad;
    g.beginPath();
    g.arc(px, py, pr, 0, Math.PI * 2);
    g.fill();
  }
}

function buildSnowSprites(doc, isDark) {
  const sprites = {};
  if (!doc) return sprites;

  // Far crisp fine snow speck
  sprites.far = createOffscreenSprite(doc, 24, (g, s) => {
    const half = s / 2;
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    if (isDark) {
      grad.addColorStop(0, "rgba(255, 255, 255, 1)");
      grad.addColorStop(0.38, "rgba(242, 248, 255, 0.84)");
      grad.addColorStop(0.76, "rgba(214, 232, 255, 0.2)");
      grad.addColorStop(1, "rgba(214, 232, 255, 0)");
    } else {
      grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
      grad.addColorStop(0.46, "rgba(244, 248, 255, 0.84)");
      grad.addColorStop(0.8, "rgba(114, 138, 176, 0.24)");
      grad.addColorStop(1, "rgba(114, 138, 176, 0)");
    }
    g.fillStyle = grad;
    g.beginPath();
    g.arc(half, half, half, 0, Math.PI * 2);
    g.fill();
  });

  // Mid soft snow flake with luminous core and smooth feathered halo
  sprites.mid = createOffscreenSprite(doc, 36, (g, s) => {
    const half = s / 2;
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    if (isDark) {
      grad.addColorStop(0, "rgba(255, 255, 255, 1)");
      grad.addColorStop(0.32, "rgba(248, 252, 255, 0.92)");
      grad.addColorStop(0.66, "rgba(224, 239, 255, 0.34)");
      grad.addColorStop(1, "rgba(224, 239, 255, 0)");
    } else {
      grad.addColorStop(0, "rgba(255, 255, 255, 1)");
      grad.addColorStop(0.38, "rgba(246, 250, 255, 0.88)");
      grad.addColorStop(0.74, "rgba(108, 134, 172, 0.26)");
      grad.addColorStop(1, "rgba(108, 134, 172, 0)");
    }
    g.fillStyle = grad;
    g.beginPath();
    g.arc(half, half, half, 0, Math.PI * 2);
    g.fill();
  });

  // Two subtly irregular natural snow puffs (soft organic silhouette, zero hard edges)
  sprites.fluffA = createOffscreenSprite(doc, 44, (g, s) =>
    drawSoftPuffSprite(
      g,
      s,
      [
        [0.0, 0.0, 0.64, 0.94],
        [-0.16, -0.1, 0.44, 0.64],
        [0.15, 0.12, 0.42, 0.58],
      ],
      isDark
    )
  );
  sprites.fluffB = createOffscreenSprite(doc, 48, (g, s) =>
    drawSoftPuffSprite(
      g,
      s,
      [
        [0.02, -0.02, 0.62, 0.9],
        [-0.18, 0.1, 0.44, 0.62],
        [0.16, -0.11, 0.4, 0.58],
        [0.04, 0.16, 0.34, 0.48],
      ],
      isDark
    )
  );

  // Near foreground creamy camera-lens bokeh snow disc
  sprites.bokeh = createOffscreenSprite(doc, 64, (g, s) => {
    const half = s / 2;
    const grad = g.createRadialGradient(half, half, 0, half, half, half);
    if (isDark) {
      grad.addColorStop(0, "rgba(255, 255, 255, 0.86)");
      grad.addColorStop(0.34, "rgba(244, 250, 255, 0.66)");
      grad.addColorStop(0.68, "rgba(224, 238, 255, 0.2)");
      grad.addColorStop(1, "rgba(224, 238, 255, 0)");
    } else {
      grad.addColorStop(0, "rgba(255, 255, 255, 0.84)");
      grad.addColorStop(0.4, "rgba(242, 247, 255, 0.6)");
      grad.addColorStop(0.74, "rgba(114, 138, 174, 0.16)");
      grad.addColorStop(1, "rgba(114, 138, 174, 0)");
    }
    g.fillStyle = grad;
    g.beginPath();
    g.arc(half, half, half, 0, Math.PI * 2);
    g.fill();
  });

  return sprites;
}

/**
 * Built-in natural Snowfall effect.
 * 4 optical depth planes, real inertia/air-drag velocity integration, spatial
 * curl-like gust eddies, localized cursor wake, and velocity-aligned optical
 * motion stretch during strong gusts and snowstorms.
 */
export function createSnowfallEffect({ doc = null, rng = Math.random } = {}) {
  let width = 1280;
  let height = 720;
  let intensity = "medium";
  let size = "medium";
  let wind = "breeze";
  let isDark = true;
  let elapsed = 0;
  let pointerX = -9999;
  let pointerY = -9999;
  let pointerVx = 0;
  let pointerVy = 0;
  let pointerActive = 0;
  let particles = [];
  let sprites = buildSnowSprites(doc, isDark);
  let spritesDarkFlag = isDark;

  function computeTargetCount() {
    const prof = SNOW_INTENSITY_PROFILES[intensity] || SNOW_INTENSITY_PROFILES.medium;
    const areaScale = clamp((width * height) / (1440 * 900), 0.62, 1.6);
    return clamp(Math.round(prof.baseCount * areaScale), prof.minCount, prof.maxCount);
  }

  function spawnParticle(initialScatter = false, fadeIn = false) {
    const layer = pickSnowLayer(rng);
    const baseRadius = randRange(layer.radiusMin, layer.radiusMax, rng);
    const terminalVy = randRange(layer.speedMin, layer.speedMax, rng);
    const alpha = randRange(layer.alphaMin, layer.alphaMax, rng);
    const spriteList = layer.sprites;
    const spriteKey = spriteList[Math.floor(rng() * spriteList.length) % spriteList.length];
    const margin = 64;
    const x = randRange(-margin, width + margin, rng);
    const y = initialScatter
      ? randRange(-margin, height + margin, rng)
      : randRange(-margin * 1.4, -baseRadius * 2, rng);

    const windProf = SNOW_WIND_PROFILES[wind] || SNOW_WIND_PROFILES.breeze;
    const initVx = windProf.baseDrift * layer.windFactor + randRange(-8, 8, rng);

    return {
      layerId: layer.depthGroup,
      depthOrder: layer.id === "deepFar" ? 0 : layer.id === "far" ? 1 : layer.id === "mid" ? 2 : 3,
      spriteKey,
      x,
      y,
      vx: initVx,
      vy: terminalVy,
      baseRadius,
      terminalVy,
      dragRate: randRange(layer.dragMin, layer.dragMax, rng),
      baseAlpha: alpha,
      fade: fadeIn ? 0.14 : 1,
      rot: randRange(0, Math.PI * 2, rng),
      vRot: (rng() < 0.5 ? -1 : 1) * randRange(0.15, 0.85, rng),
      phase: randRange(0, Math.PI * 2, rng),
      phase2: randRange(0, Math.PI * 2, rng),
      swayAmp: randRange(layer.swayAmpMin, layer.swayAmpMax, rng),
      swayFreq: randRange(layer.swayFreqMin, layer.swayFreqMax, rng),
      windFactor: layer.windFactor,
      twinkleSpeed: randRange(0.7, 1.9, rng),
      twinklePhase: randRange(0, Math.PI * 2, rng),
      vxBias: randRange(-7, 7, rng),
    };
  }

  function reconcileCount(initialScatter = false) {
    const target = computeTargetCount();
    if (particles.length < target) {
      const wasEmpty = particles.length === 0;
      const addCount = target - particles.length;
      for (let i = 0; i < addCount; i++) {
        particles.push(spawnParticle(true, !initialScatter && !wasEmpty));
      }
      particles.sort((a, b) => a.depthOrder - b.depthOrder);
    } else if (particles.length > target) {
      particles.length = target;
    }
  }

  function ensureSprites() {
    if (spritesDarkFlag !== isDark || (!sprites.mid && doc)) {
      sprites = buildSnowSprites(doc, isDark);
      spritesDarkFlag = isDark;
    }
  }

  return {
    id: "snowfall",

    configure(cfg = {}) {
      if (cfg.intensity && SNOW_INTENSITY_PROFILES[cfg.intensity]) {
        intensity = cfg.intensity;
      }
      if (cfg.size && SNOW_SIZE_PROFILES[cfg.size]) {
        size = cfg.size;
      }
      if (cfg.wind && SNOW_WIND_PROFILES[cfg.wind]) {
        wind = cfg.wind;
      }
      if (typeof cfg.isDark === "boolean") {
        isDark = cfg.isDark;
      }
      ensureSprites();
      reconcileCount(particles.length === 0);
    },

    resize(nextW, nextH) {
      const prevW = width || nextW || 1280;
      const prevH = height || nextH || 720;
      width = Math.max(1, Math.round(Number(nextW) || 1280));
      height = Math.max(1, Math.round(Number(nextH) || 720));
      if (particles.length > 0 && prevW > 0 && prevH > 0) {
        const sx = width / prevW;
        const sy = height / prevH;
        for (const p of particles) {
          p.x *= sx;
          p.y *= sy;
        }
      }
      reconcileCount(particles.length === 0);
    },

    onPointerMotion(x, y, vxPxPerSec, vyPxPerSec) {
      if (Number.isFinite(x) && Number.isFinite(y)) {
        pointerX = x;
        pointerY = y;
      }
      const windProf = SNOW_WIND_PROFILES[wind] || SNOW_WIND_PROFILES.breeze;
      const clampedVx = clamp(Number(vxPxPerSec) || 0, -900, 900) * 0.22 * windProf.pointerScale;
      const clampedVy = clamp(Number(vyPxPerSec) || 0, -900, 900) * 0.16 * windProf.pointerScale;
      pointerVx = pointerVx * 0.65 + clampedVx * 0.35;
      pointerVy = pointerVy * 0.65 + clampedVy * 0.35;
      pointerActive = 1;
    },

    onPointerVelocity(vxNorm) {
      const windProf = SNOW_WIND_PROFILES[wind] || SNOW_WIND_PROFILES.breeze;
      const impulse = clamp(Number(vxNorm) || 0, -1, 1) * 90 * windProf.pointerScale;
      pointerVx = clamp(pointerVx * 0.7 + impulse * 0.3, -120, 120);
      pointerActive = Math.max(pointerActive, 0.5);
    },

    step(dtSec) {
      const dt = clamp(Number(dtSec) || 0, 0, 0.05);
      if (dt <= 0) return;

      elapsed += dt;
      // Decay cursor wake smoothly
      const wakeDecay = Math.pow(0.08, dt);
      pointerVx *= wakeDecay;
      pointerVy *= wakeDecay;
      pointerActive *= Math.pow(0.15, dt);
      if (pointerActive < 0.01) {
        pointerActive = 0;
        pointerVx = 0;
        pointerVy = 0;
      }

      const intProf = SNOW_INTENSITY_PROFILES[intensity] || SNOW_INTENSITY_PROFILES.medium;
      const sizeProf = SNOW_SIZE_PROFILES[size] || SNOW_SIZE_PROFILES.medium;
      const windProf = SNOW_WIND_PROFILES[wind] || SNOW_WIND_PROFILES.breeze;

      // Multi-frequency atmospheric gust envelope (long swells + brisk bursts)
      const gustWave =
        Math.sin(elapsed * 0.24) * 0.52 +
        Math.sin(elapsed * 0.68 + 1.3) * 0.32 +
        Math.sin(elapsed * 1.48 + 0.4) * 0.16;
      const globalWind = windProf.baseDrift + gustWave * windProf.gustAmp;

      const margin = 64;
      const wrapW = width + margin * 2;
      const wakeRadius = 155;
      const wakeRadiusSq = wakeRadius * wakeRadius;
      const hasWake = pointerActive > 0.02 && pointerX > -500;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Smooth 2D spatial turbulence field — creates rolling sheets & local swirling eddies
        const spatialX = p.x * 0.0028;
        const spatialY = p.y * 0.0036;
        const eddy1 = Math.sin(spatialY + elapsed * 0.95 + spatialX * 0.55);
        const eddy2 = Math.cos(spatialX - elapsed * 0.72 + spatialY * 0.45);
        const turbX = (eddy1 * 0.65 + Math.sin(spatialY * 2.1 - elapsed * 1.55 + p.phase) * 0.35) * windProf.turbulence;
        const turbY = (eddy2 * 0.65 + Math.cos(spatialX * 1.9 + elapsed * 1.2 + p.phase2) * 0.35) * windProf.updraft;

        // Dual-harmonic gentle flutter (leaf-like oscillation as flakes settle through air)
        const flutter =
          Math.cos(elapsed * p.swayFreq + p.phase) * p.swayAmp +
          Math.sin(elapsed * p.swayFreq * 1.71 + p.phase2) * (p.swayAmp * 0.34);

        let targetVx =
          (globalWind + turbX) * p.windFactor + flutter * windProf.swayScale + p.vxBias;
        let targetVy = Math.max(
          8,
          p.terminalVy * intProf.speedScale * sizeProf.speedFactor + turbY * p.windFactor
        );

        // Localized cursor wake: gently swirls nearby flakes without jolting the whole screen
        if (hasWake && p.depthOrder >= 1) {
          const dx = p.x - pointerX;
          const dy = p.y - pointerY;
          const distSq = dx * dx + dy * dy;
          if (distSq < wakeRadiusSq && distSq > 1) {
            const falloff = (1 - Math.sqrt(distSq) / wakeRadius) * pointerActive * p.windFactor;
            targetVx += pointerVx * falloff * 1.6;
            targetVy += pointerVy * falloff * 1.2;
          }
        }

        // Exponential air-drag velocity integration (smooth momentum through gusts!)
        const blend = 1 - Math.exp(-p.dragRate * dt);
        p.vx += (targetVx - p.vx) * blend;
        p.vy += (targetVy - p.vy) * blend;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;

        if (p.fade < 1) {
          p.fade = Math.min(1, p.fade + dt * 1.8);
        }

        // Seamless horizontal wrap
        if (p.x > width + margin) {
          p.x -= wrapW;
        } else if (p.x < -margin) {
          p.x += wrapW;
        }

        // Seamless vertical respawn above top edge
        if (p.y > height + margin) {
          p.y = -p.baseRadius * sizeProf.radiusScale * 2 - randRange(6, 36, rng);
          p.x = randRange(-margin, width + margin, rng);
          p.phase = randRange(0, Math.PI * 2, rng);
        }
      }
    },

    render(ctx) {
      if (!ctx) return;
      ensureSprites();
      ctx.clearRect(0, 0, width, height);

      const sizeProf = SNOW_SIZE_PROFILES[size] || SNOW_SIZE_PROFILES.medium;
      const windProf = SNOW_WIND_PROFILES[wind] || SNOW_WIND_PROFILES.breeze;
      const topFade = 46;
      const bottomFade = 38;
      const prevAlpha = ctx.globalAlpha;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        let edgeFade = 1;
        if (p.y < topFade) {
          edgeFade = clamp((p.y + 20) / (topFade + 20), 0, 1);
        } else if (p.y > height - bottomFade) {
          edgeFade = clamp((height + 18 - p.y) / (bottomFade + 18), 0, 1);
        }
        if (edgeFade <= 0.01) continue;

        const shimmer = 0.88 + 0.12 * Math.sin(elapsed * p.twinkleSpeed + p.twinklePhase);
        const alpha = clamp(p.baseAlpha * edgeFade * shimmer * (p.fade ?? 1), 0, 1);
        if (alpha <= 0.01) continue;

        const r = p.baseRadius * sizeProf.radiusScale;
        const sprite = sprites[p.spriteKey];
        ctx.globalAlpha = alpha;

        if (sprite) {
          const drawR = r * (p.spriteKey === "bokeh" ? 1.56 : 1.38);
          const d = drawR * 2;
          const speedMag = Math.hypot(p.vx, p.vy);
          const shouldStretch =
            speedMag > windProf.streakSpeed && typeof ctx.save === "function";

          if (shouldStretch) {
            // Natural camera shutter motion-blur elongation along velocity vector in gusts/storms
            const stretch = clamp(1 + (speedMag - windProf.streakSpeed) / 170, 1.06, 2.25);
            const squeeze = clamp(1 / Math.sqrt(stretch), 0.66, 0.96);
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(Math.atan2(p.vy, p.vx));
            ctx.scale(stretch, squeeze);
            ctx.drawImage(sprite, -drawR, -drawR, d, d);
            ctx.restore();
          } else if (
            (p.spriteKey === "fluffA" || p.spriteKey === "fluffB") &&
            typeof ctx.save === "function"
          ) {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.drawImage(sprite, -drawR, -drawR, d, d);
            ctx.restore();
          } else {
            ctx.drawImage(sprite, p.x - drawR, p.y - drawR, d, d);
          }
        } else {
          ctx.fillStyle = isDark ? "#f4f8ff" : "#ffffff";
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalAlpha = prevAlpha;
    },

    getParticleCount() {
      return particles.length;
    },

    getParticles() {
      return particles;
    },

    getSpriteKeys() {
      return Object.keys(sprites);
    },

    destroy() {
      particles = [];
    },
  };
}

/**
 * MozaikaWallpaperEngine
 * Manages canvas lifecycle, HiDPI scaling, visibility/reduced-motion pausing,
 * cursor wake capture, and pluggable live wallpaper effects.
 */
export class MozaikaWallpaperEngine {
  constructor({
    canvas = null,
    win = typeof window !== "undefined" ? window : null,
    doc = typeof document !== "undefined" ? document : null,
    rng = Math.random,
  } = {}) {
    this._canvas = canvas;
    this._win = win;
    this._doc = doc;
    this._rng = rng;
    this._ctx = null;

    this._registry = new Map();
    this._activeEffect = null;
    this._config = { effect: "none", intensity: "medium", size: "medium", wind: "breeze" };
    this._isDark = true;

    this._width = 0;
    this._height = 0;
    this._dpr = 1;
    this._rafId = null;
    this._lastTs = 0;
    this._running = false;
    this._frameCount = 0;
    this._destroyed = false;
    this._reducedMotion = false;
    this._lastPointerX = null;
    this._lastPointerY = null;
    this._lastPointerTs = 0;

    this._onResize = this._handleResize.bind(this);
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onMotionChange = this._handleMotionChange.bind(this);
    this._onFrame = this._tick.bind(this);

    // Register built-in effects
    this.registerEffect("snowfall", (opts) => createSnowfallEffect(opts));

    this._bindEnvironment();
  }

  registerEffect(id, factory) {
    const key = String(id || "").trim().toLowerCase();
    if (!key || key === "none" || typeof factory !== "function") return false;
    this._registry.set(key, factory);
    return true;
  }

  listRegisteredEffects() {
    return ["none", ...Array.from(this._registry.keys())];
  }

  _bindEnvironment() {
    if (this._canvas) {
      try {
        this._ctx = this._canvas.getContext?.("2d", { alpha: true }) || null;
      } catch (_) {
        this._ctx = null;
      }
    }

    if (this._win?.addEventListener) {
      this._win.addEventListener("resize", this._onResize, { passive: true });
      this._win.addEventListener("pointermove", this._onPointerMove, { passive: true });
    }
    if (this._doc?.addEventListener) {
      this._doc.addEventListener("visibilitychange", this._onVisibilityChange, { passive: true });
    }
    if (typeof this._win?.matchMedia === "function") {
      try {
        this._motionQuery = this._win.matchMedia("(prefers-reduced-motion: reduce)");
        this._reducedMotion = Boolean(this._motionQuery?.matches);
        this._motionQuery?.addEventListener?.("change", this._onMotionChange);
      } catch (_) {}
    }

    this._handleResize();
  }

  _handleResize() {
    if (this._destroyed) return;
    const rawW =
      this._canvas?.clientWidth ||
      this._win?.innerWidth ||
      1280;
    const rawH =
      this._canvas?.clientHeight ||
      this._win?.innerHeight ||
      720;
    const width = Math.max(1, Math.round(rawW));
    const height = Math.max(1, Math.round(rawH));
    const dpr = clamp(Number(this._win?.devicePixelRatio) || 1, 1, 2);

    this._width = width;
    this._height = height;
    this._dpr = dpr;

    if (this._canvas) {
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (this._canvas.width !== targetW) this._canvas.width = targetW;
      if (this._canvas.height !== targetH) this._canvas.height = targetH;
      if (this._ctx && typeof this._ctx.setTransform === "function") {
        this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    this._activeEffect?.resize?.(width, height);
    if (this._activeEffect && this._reducedMotion) {
      this.render();
    }
  }

  _handleVisibilityChange() {
    if (this._destroyed) return;
    if (this._doc?.hidden) {
      this._pauseLoop();
    } else if (this._config.effect !== "none" && !this._reducedMotion) {
      this._startLoop();
    }
  }

  _handleMotionChange(evt) {
    if (this._destroyed) return;
    this._reducedMotion = Boolean(evt?.matches ?? this._motionQuery?.matches);
    if (this._config.effect === "none") return;
    if (this._reducedMotion) {
      this._pauseLoop();
      this.render();
    } else if (!this._doc?.hidden) {
      this._startLoop();
    }
  }

  _handlePointerMove(evt) {
    if (this._destroyed || !this._running || !this._activeEffect) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const x = Number(evt?.clientX);
    const y = Number(evt?.clientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (this._lastPointerX !== null && this._lastPointerY !== null && this._lastPointerTs > 0) {
      const dtSec = (now - this._lastPointerTs) / 1000;
      if (dtSec > 0.004 && dtSec < 0.16) {
        const vx = (x - this._lastPointerX) / dtSec;
        const vy = (y - this._lastPointerY) / dtSec;
        if (typeof this._activeEffect.onPointerMotion === "function") {
          this._activeEffect.onPointerMotion(x, y, vx, vy);
        } else if (typeof this._activeEffect.onPointerVelocity === "function") {
          this._activeEffect.onPointerVelocity(clamp((vx / 1800), -1, 1));
        }
      }
    }
    this._lastPointerX = x;
    this._lastPointerY = y;
    this._lastPointerTs = now;
  }

  setConfig(nextConfig = {}) {
    if (this._destroyed) return this.getState();

    const merged = normalizeWallpaperEffectConfig({
      effect: nextConfig.effect ?? nextConfig.wallpaperEffect ?? this._config.effect,
      intensity:
        nextConfig.intensity ?? nextConfig.wallpaperEffectIntensity ?? this._config.intensity,
      size: nextConfig.size ?? nextConfig.wallpaperEffectSize ?? this._config.size,
      wind: nextConfig.wind ?? nextConfig.wallpaperEffectWind ?? this._config.wind,
    });
    const prevConfig = this._config;
    const prevIsDark = this._isDark;
    if (typeof nextConfig.isDark === "boolean") {
      this._isDark = nextConfig.isDark;
    }

    const prevEffect = prevConfig.effect;
    const configUnchanged =
      prevEffect === merged.effect &&
      prevConfig.intensity === merged.intensity &&
      prevConfig.size === merged.size &&
      prevConfig.wind === merged.wind &&
      prevIsDark === this._isDark;
    this._config = merged;

    if (configUnchanged && merged.effect !== "none" && this._activeEffect) {
      if (!this._reducedMotion && !this._doc?.hidden && !this._running) {
        this._startLoop();
      }
      return this.getState();
    }

    if (merged.effect === "none" || !this._registry.has(merged.effect)) {
      this._pauseLoop();
      this._activeEffect?.destroy?.();
      this._activeEffect = null;
      this._clearCanvas();
      if (this._canvas) {
        this._canvas.hidden = true;
        this._canvas.dataset.effect = "none";
      }
      if (this._doc?.documentElement) {
        this._doc.documentElement.setAttribute("mozaika-wallpaper-effect", "none");
      }
      return this.getState();
    }

    if (prevEffect !== merged.effect || !this._activeEffect) {
      this._activeEffect?.destroy?.();
      const factory = this._registry.get(merged.effect);
      this._activeEffect = factory({ doc: this._doc, rng: this._rng });
      this._handleResize();
    }

    this._activeEffect.configure?.({
      intensity: merged.intensity,
      size: merged.size,
      wind: merged.wind,
      isDark: this._isDark,
    });

    if (this._canvas) {
      this._canvas.hidden = false;
      this._canvas.dataset.effect = merged.effect;
    }
    if (this._doc?.documentElement) {
      this._doc.documentElement.setAttribute("mozaika-wallpaper-effect", merged.effect);
    }

    if (this._reducedMotion) {
      this._pauseLoop();
      this.render();
    } else if (!this._doc?.hidden) {
      this._startLoop();
      this.render();
    }

    return this.getState();
  }

  _clearCanvas() {
    if (this._ctx && this._width > 0 && this._height > 0) {
      try {
        this._ctx.clearRect(0, 0, this._width, this._height);
      } catch (_) {}
    }
  }

  _startLoop() {
    if (this._destroyed || this._running || !this._activeEffect) return;
    if (typeof this._win?.requestAnimationFrame !== "function") {
      this._running = true;
      return;
    }
    this._running = true;
    this._lastTs = 0;
    this._rafId = this._win.requestAnimationFrame(this._onFrame);
  }

  _pauseLoop() {
    this._running = false;
    this._lastTs = 0;
    if (this._rafId !== null && typeof this._win?.cancelAnimationFrame === "function") {
      try {
        this._win.cancelAnimationFrame(this._rafId);
      } catch (_) {}
    }
    this._rafId = null;
  }

  _tick(ts) {
    if (this._destroyed || !this._running || !this._activeEffect) {
      this._rafId = null;
      return;
    }
    if (this._doc?.hidden || this._reducedMotion) {
      this._pauseLoop();
      return;
    }

    const dtSec = this._lastTs > 0 ? clamp((ts - this._lastTs) / 1000, 0.001, 0.05) : 1 / 60;
    this._lastTs = ts;

    this.step(dtSec);
    this.render();

    if (this._running && typeof this._win?.requestAnimationFrame === "function") {
      this._rafId = this._win.requestAnimationFrame(this._onFrame);
    }
  }

  step(dtSec = 1 / 60) {
    if (!this._activeEffect) return;
    this._activeEffect.step?.(dtSec);
    this._frameCount += 1;
  }

  render() {
    if (!this._activeEffect || !this._ctx) return;
    if (typeof this._ctx.setTransform === "function") {
      this._ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
    }
    this._activeEffect.render?.(this._ctx);
  }

  getState() {
    return {
      effect: this._config.effect,
      intensity: this._config.intensity,
      size: this._config.size,
      wind: this._config.wind,
      isDark: this._isDark,
      running: this._running,
      paused: Boolean(this._config.effect !== "none" && !this._running),
      reducedMotion: this._reducedMotion,
      particleCount: this._activeEffect?.getParticleCount?.() ?? 0,
      width: this._width,
      height: this._height,
      frameCount: this._frameCount,
    };
  }

  destroy() {
    this._destroyed = true;
    this._pauseLoop();
    this._activeEffect?.destroy?.();
    this._activeEffect = null;
    this._clearCanvas();
    if (this._win?.removeEventListener) {
      this._win.removeEventListener("resize", this._onResize);
      this._win.removeEventListener("pointermove", this._onPointerMove);
    }
    if (this._doc?.removeEventListener) {
      this._doc.removeEventListener("visibilitychange", this._onVisibilityChange);
    }
    if (this._motionQuery?.removeEventListener) {
      try {
        this._motionQuery.removeEventListener("change", this._onMotionChange);
      } catch (_) {}
    }
  }
}

export function createWallpaperEngine(options = {}) {
  return new MozaikaWallpaperEngine(options);
}
