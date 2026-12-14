<!-- src/components/layout/SnowOverlay.vue -->
<script setup lang="ts">
/**
 * SnowOverlay — full-viewport, pointer-transparent canvas snowfall rendered above
 * the entire app shell. Supports six visual styles, live opacity control, and
 * automatic light/dark theme palette adaptation.
 *
 * Variants:
 * - `soft`        — Layered soft snowflakes with 3-tier parallax depth and calm sway.
 * - `crystals`    — Procedural 6-point ice crystals that rotate and tumble gently.
 * - `minimal`     — Ultra-fine, slow micro-snow dust for zero reading distraction.
 * - `blizzard`    — Wind-swept winter flurry with organic gusts and subtle velocity streaks.
 * - `bokeh`       — Dreamy out-of-focus cinematic snow orbs paired with fine sparkles.
 * - `interactive` — Crisp snowfall that softly parts and swirls around the cursor.
 */
import { ref, watch, onUnmounted } from 'vue';
import { useUIStore, type SnowVariant } from '@/stores/ui';

const ui = useUIStore();
const canvasRef = ref<HTMLCanvasElement | null>(null);

interface Particle {
  x: number;
  y: number;
  size: number;
  baseAlpha: number;
  vy: number;
  vx: number;
  phase: number;
  swayFreq: number;
  swayAmp: number;
  twinkleFreq: number;
  rotation: number;
  rotSpeed: number;
  tumblePhase: number;
  tumbleFreq: number;
  layer: number; // 0 = far, 1 = mid, 2 = near
  spriteIdx: number;
  kind: 'soft' | 'crisp' | 'crystal' | 'bokeh';
  extraVx: number;
  extraVy: number;
  windFactor: number;
}

interface SpriteBank {
  soft: HTMLCanvasElement;
  crisp: HTMLCanvasElement;
  crystals: HTMLCanvasElement[];
  bokeh: HTMLCanvasElement[];
}

let ctx: CanvasRenderingContext2D | null = null;
let sprites: SpriteBank | null = null;
let particles: Particle[] = [];
let width = 0;
let height = 0;
let dpr = 1;
let rafId: number | null = null;
let lastTimestamp = 0;
let elapsed = 0;
let isTabHidden = typeof document !== 'undefined' ? document.hidden : false;
let isPointerListening = false;
let isLifecycleBound = false;

const pointer = {
  x: -9999,
  y: -9999,
  vx: 0,
  vy: 0,
  lastX: 0,
  lastY: 0,
  lastTime: 0,
  active: false,
};

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

// ---------------------------------------------------------------------------
// Offscreen sprite builders (rebuilt only on mount or light/dark theme switch)
// ---------------------------------------------------------------------------

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  return [c, g];
}

function buildSoftSprite(dark: boolean): HTMLCanvasElement {
  const size = 64;
  const half = size / 2;
  const [c, g] = makeCanvas(size);
  const grad = g.createRadialGradient(half, half, 0, half, half, half);

  if (dark) {
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.32, 'rgba(238, 248, 255, 0.88)');
    grad.addColorStop(0.68, 'rgba(208, 232, 255, 0.28)');
    grad.addColorStop(1, 'rgba(208, 232, 255, 0)');
  } else {
    // Cool frosted ice-slate gradient so snowflakes stay crisp against white themes
    grad.addColorStop(0, 'rgba(248, 252, 255, 0.96)');
    grad.addColorStop(0.38, 'rgba(138, 176, 218, 0.86)');
    grad.addColorStop(0.74, 'rgba(104, 146, 196, 0.34)');
    grad.addColorStop(1, 'rgba(104, 146, 196, 0)');
  }

  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function buildCrispSprite(dark: boolean): HTMLCanvasElement {
  const size = 32;
  const half = size / 2;
  const [c, g] = makeCanvas(size);
  const grad = g.createRadialGradient(half, half, 0, half, half, half);

  if (dark) {
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.5, 'rgba(242, 250, 255, 0.85)');
    grad.addColorStop(0.82, 'rgba(215, 236, 255, 0.2)');
    grad.addColorStop(1, 'rgba(215, 236, 255, 0)');
  } else {
    grad.addColorStop(0, 'rgba(105, 146, 195, 0.95)');
    grad.addColorStop(0.55, 'rgba(128, 168, 212, 0.72)');
    grad.addColorStop(0.85, 'rgba(128, 168, 212, 0.16)');
    grad.addColorStop(1, 'rgba(128, 168, 212, 0)');
  }

  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function buildCrystalSprites(dark: boolean): HTMLCanvasElement[] {
  const size = 96;
  const half = size / 2;
  const strokeColor = dark ? 'rgba(244, 250, 255, 0.96)' : 'rgba(90, 136, 188, 0.92)';
  const fillColor = dark ? 'rgba(255, 255, 255, 0.9)' : 'rgba(116, 160, 208, 0.85)';
  const glowColor = dark ? 'rgba(182, 224, 255, 0.75)' : 'rgba(130, 176, 224, 0.4)';

  const makeCrystal = (drawArm: (g: CanvasRenderingContext2D, r: number) => void): HTMLCanvasElement => {
    const [c, g] = makeCanvas(size);
    g.translate(half, half);
    g.strokeStyle = strokeColor;
    g.fillStyle = fillColor;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.shadowColor = glowColor;
    g.shadowBlur = dark ? 6 : 3.5;

    const r = 34;
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      drawArm(g, r);
      g.restore();
    }
    return c;
  };

  // 0: Classic dendrite snowflake
  const dendrite = makeCrystal((g, r) => {
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r);
    // Inner pair of branches
    g.moveTo(0, -r * 0.42);
    g.lineTo(-r * 0.26, -r * 0.62);
    g.moveTo(0, -r * 0.42);
    g.lineTo(r * 0.26, -r * 0.62);
    // Outer pair of branches
    g.moveTo(0, -r * 0.72);
    g.lineTo(-r * 0.17, -r * 0.88);
    g.moveTo(0, -r * 0.72);
    g.lineTo(r * 0.17, -r * 0.88);
    g.stroke();

    // Small inner hex ring segment
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(0, -r * 0.22);
    g.lineTo(r * 0.19, -r * 0.11);
    g.stroke();
  });

  // 1: Feathery fern crystal
  const fern = makeCrystal((g, r) => {
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r);
    g.stroke();

    const levels: [number, number][] = [
      [0.3, 0.22],
      [0.54, 0.25],
      [0.76, 0.16],
    ];
    g.lineWidth = 2.0;
    g.beginPath();
    for (const [pos, len] of levels) {
      g.moveTo(0, -r * pos);
      g.lineTo(-r * len, -r * (pos + len * 0.75));
      g.moveTo(0, -r * pos);
      g.lineTo(r * len, -r * (pos + len * 0.75));
    }
    g.stroke();
  });

  // 2: Hexagonal plate with forked spokes
  const hexPlate = makeCrystal((g, r) => {
    g.lineWidth = 2.3;
    g.beginPath();
    // Outer hexagon edge
    g.moveTo(0, -r * 0.44);
    g.lineTo(r * 0.38, -r * 0.22);
    // Inner hexagon edge
    g.moveTo(0, -r * 0.22);
    g.lineTo(r * 0.19, -r * 0.11);
    // Radiating spoke + Y-tip
    g.moveTo(0, -r * 0.22);
    g.lineTo(0, -r * 0.96);
    g.moveTo(0, -r * 0.74);
    g.lineTo(-r * 0.17, -r * 0.92);
    g.moveTo(0, -r * 0.74);
    g.lineTo(r * 0.17, -r * 0.92);
    g.stroke();
  });

  // 3: Delicate frost star with diamond mid-node
  const frostStar = makeCrystal((g, r) => {
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r);
    g.moveTo(-r * 0.14, -r * 0.62);
    g.lineTo(r * 0.14, -r * 0.62);
    g.stroke();

    // Tiny diamond accent along each arm
    g.beginPath();
    g.moveTo(0, -r * 0.32);
    g.lineTo(r * 0.08, -r * 0.43);
    g.lineTo(0, -r * 0.54);
    g.lineTo(-r * 0.08, -r * 0.43);
    g.closePath();
    g.fill();
  });

  return [dendrite, fern, hexPlate, frostStar];
}

function buildBokehSprites(dark: boolean): HTMLCanvasElement[] {
  const size = 96;
  const half = size / 2;
  const palettes: [number, number, number][] = dark
    ? [
        [255, 255, 255], // Pure winter white
        [202, 232, 255], // Glacier blue
        [255, 245, 230], // Soft warm snow-glow
      ]
    : [
        [124, 168, 216], // Frosted sky blue
        [148, 184, 224], // Powder blue
        [104, 150, 198], // Winter slate
      ];

  const results: HTMLCanvasElement[] = [];

  for (const [r, gr, b] of palettes) {
    // Optical lens aperture disc (translucent interior + subtle luminous rim)
    const [disc, g1] = makeCanvas(size);
    const grad1 = g1.createRadialGradient(half, half, 0, half, half, half);
    grad1.addColorStop(0, `rgba(${r}, ${gr}, ${b}, ${dark ? 0.38 : 0.3})`);
    grad1.addColorStop(0.62, `rgba(${r}, ${gr}, ${b}, ${dark ? 0.44 : 0.38})`);
    grad1.addColorStop(0.8, `rgba(${r}, ${gr}, ${b}, ${dark ? 0.68 : 0.58})`);
    grad1.addColorStop(0.9, `rgba(${r}, ${gr}, ${b}, ${dark ? 0.22 : 0.18})`);
    grad1.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`);
    g1.fillStyle = grad1;
    g1.fillRect(0, 0, size, size);
    results.push(disc);

    // Smooth gaussian bloom orb
    const [orb, g2] = makeCanvas(size);
    const grad2 = g2.createRadialGradient(half, half, 0, half, half, half);
    grad2.addColorStop(0, `rgba(${r}, ${gr}, ${b}, ${dark ? 0.85 : 0.65})`);
    grad2.addColorStop(0.35, `rgba(${r}, ${gr}, ${b}, ${dark ? 0.45 : 0.38})`);
    grad2.addColorStop(0.72, `rgba(${r}, ${gr}, ${b}, ${dark ? 0.12 : 0.1})`);
    grad2.addColorStop(1, `rgba(${r}, ${gr}, ${b}, 0)`);
    g2.fillStyle = grad2;
    g2.fillRect(0, 0, size, size);
    results.push(orb);
  }

  return results;
}

function rebuildSprites() {
  const dark = ui.isDark;
  sprites = {
    soft: buildSoftSprite(dark),
    crisp: buildCrispSprite(dark),
    crystals: buildCrystalSprites(dark),
    bokeh: buildBokehSprites(dark),
  };
}

// ---------------------------------------------------------------------------
// Particle creation per variant
// ---------------------------------------------------------------------------

function areaScale(): number {
  return clamp((width * height) / (1440 * 900), 0.45, 1.45);
}

function createParticle(variant: SnowVariant, randomY: boolean): Particle {
  const base: Particle = {
    x: rand(-40, width + 40),
    y: randomY ? rand(-40, height + 20) : rand(-60, -10),
    size: 6,
    baseAlpha: 0.7,
    vy: 50,
    vx: 0,
    phase: rand(0, Math.PI * 2),
    swayFreq: rand(0.4, 1.1),
    swayAmp: rand(12, 32),
    twinkleFreq: rand(0.8, 2.2),
    rotation: rand(0, Math.PI * 2),
    rotSpeed: rand(-0.6, 0.6),
    tumblePhase: rand(0, Math.PI * 2),
    tumbleFreq: rand(0.6, 1.5),
    layer: 1,
    spriteIdx: 0,
    kind: 'soft',
    extraVx: 0,
    extraVy: 0,
    windFactor: 1,
  };

  switch (variant) {
    case 'soft': {
      const roll = Math.random();
      if (roll < 0.45) {
        // Far layer
        base.layer = 0;
        base.size = rand(2.5, 5);
        base.vy = rand(22, 42);
        base.baseAlpha = rand(0.35, 0.58);
        base.swayAmp = rand(8, 18);
        base.swayFreq = rand(0.35, 0.75);
      } else if (roll < 0.8) {
        // Mid layer
        base.layer = 1;
        base.size = rand(5.5, 9.5);
        base.vy = rand(45, 74);
        base.baseAlpha = rand(0.55, 0.82);
        base.swayAmp = rand(16, 32);
        base.swayFreq = rand(0.5, 0.95);
      } else {
        // Near soft-focus layer
        base.layer = 2;
        base.size = rand(10.5, 16.5);
        base.vy = rand(76, 112);
        base.baseAlpha = rand(0.68, 0.95);
        base.swayAmp = rand(24, 44);
        base.swayFreq = rand(0.4, 0.85);
      }
      base.vx = rand(-8, 12);
      base.kind = 'soft';
      break;
    }

    case 'crystals': {
      const isCrystal = Math.random() < 0.64;
      if (isCrystal) {
        const tier = Math.random();
        base.kind = 'crystal';
        base.spriteIdx = Math.floor(Math.random() * 4);
        base.layer = tier < 0.5 ? 1 : 2;
        base.size = tier < 0.5 ? rand(13, 19) : rand(20, 29);
        base.vy = tier < 0.5 ? rand(26, 48) : rand(44, 72);
        base.baseAlpha = tier < 0.5 ? rand(0.55, 0.8) : rand(0.75, 0.98);
        base.rotSpeed = rand(-0.75, 0.75);
        base.tumbleFreq = rand(0.55, 1.35);
        base.swayAmp = rand(16, 36);
        base.swayFreq = rand(0.35, 0.75);
        base.vx = rand(-6, 10);
      } else {
        // Fine background snow companion dots for visual depth
        base.kind = 'soft';
        base.layer = 0;
        base.size = rand(2.2, 4.5);
        base.vy = rand(20, 38);
        base.baseAlpha = rand(0.28, 0.52);
        base.swayAmp = rand(8, 16);
        base.vx = rand(-5, 8);
      }
      break;
    }

    case 'minimal': {
      base.kind = Math.random() < 0.75 ? 'crisp' : 'soft';
      const near = Math.random() < 0.3;
      base.layer = near ? 1 : 0;
      base.size = near ? rand(3.2, 4.8) : rand(1.6, 3.0);
      base.vy = near ? rand(28, 46) : rand(14, 28);
      base.baseAlpha = near ? rand(0.48, 0.78) : rand(0.24, 0.52);
      base.swayAmp = rand(5, 14);
      base.swayFreq = rand(0.3, 0.65);
      base.vx = rand(-4, 6);
      break;
    }

    case 'blizzard': {
      const roll = Math.random();
      base.kind = 'soft';
      if (roll < 0.4) {
        // Distant swirling powder
        base.layer = 0;
        base.size = rand(2.4, 4.6);
        base.vy = rand(55, 95);
        base.baseAlpha = rand(0.32, 0.56);
        base.windFactor = rand(0.55, 0.85);
      } else if (roll < 0.78) {
        // Mid wind-driven flakes
        base.layer = 1;
        base.size = rand(5, 8.5);
        base.vy = rand(105, 165);
        base.baseAlpha = rand(0.58, 0.84);
        base.windFactor = rand(0.95, 1.25);
      } else {
        // Foreground fast streaks
        base.layer = 2;
        base.size = rand(8.5, 13.5);
        base.vy = rand(165, 245);
        base.baseAlpha = rand(0.72, 0.96);
        base.windFactor = rand(1.25, 1.6);
      }
      base.swayAmp = rand(18, 45);
      base.swayFreq = rand(1.0, 2.2);
      break;
    }

    case 'bokeh': {
      const roll = Math.random();
      if (roll < 0.52) {
        // Tiny crisp twinkling snow dust in the far background
        base.kind = 'crisp';
        base.layer = 0;
        base.size = rand(2, 4.2);
        base.vy = rand(14, 30);
        base.baseAlpha = rand(0.32, 0.78);
        base.swayAmp = rand(8, 18);
        base.twinkleFreq = rand(1.2, 2.8);
      } else if (roll < 0.82) {
        // Mid-ground soft bokeh circles
        base.kind = 'bokeh';
        base.spriteIdx = Math.floor(Math.random() * 6);
        base.layer = 1;
        base.size = rand(14, 26);
        base.vy = rand(18, 34);
        base.baseAlpha = rand(0.32, 0.56);
        base.swayAmp = rand(14, 28);
        base.swayFreq = rand(0.25, 0.55);
        base.twinkleFreq = rand(0.5, 1.1);
      } else {
        // Foreground large dreamy lens bokeh globes
        base.kind = 'bokeh';
        base.spriteIdx = Math.floor(Math.random() * 6);
        base.layer = 2;
        base.size = rand(32, 66);
        base.vy = rand(12, 24);
        base.baseAlpha = rand(0.18, 0.36);
        base.swayAmp = rand(20, 42);
        base.swayFreq = rand(0.2, 0.42);
        base.twinkleFreq = rand(0.35, 0.75);
      }
      base.vx = rand(-5, 7);
      break;
    }

    case 'interactive': {
      const isCrystal = Math.random() < 0.22;
      if (isCrystal) {
        base.kind = 'crystal';
        base.spriteIdx = Math.floor(Math.random() * 4);
        base.layer = 2;
        base.size = rand(11, 17);
        base.vy = rand(38, 66);
        base.baseAlpha = rand(0.62, 0.9);
        base.rotSpeed = rand(-0.85, 0.85);
        base.swayAmp = rand(14, 28);
      } else {
        const near = Math.random() < 0.45;
        base.kind = 'soft';
        base.layer = near ? 1 : 0;
        base.size = near ? rand(5.5, 10.5) : rand(2.5, 5.2);
        base.vy = near ? rand(46, 82) : rand(24, 46);
        base.baseAlpha = near ? rand(0.58, 0.88) : rand(0.35, 0.62);
        base.swayAmp = rand(12, 26);
      }
      base.vx = rand(-6, 8);
      break;
    }
  }

  return base;
}

function getTargetCount(variant: SnowVariant): number {
  const baseCounts: Record<SnowVariant, number> = {
    soft: 125,
    crystals: 92,
    minimal: 85,
    blizzard: 175,
    bokeh: 88,
    interactive: 125,
  };
  return Math.round(baseCounts[variant] * areaScale());
}

function seedParticles(variant: SnowVariant) {
  const count = getTargetCount(variant);
  particles = new Array<Particle>(count);
  for (let i = 0; i < count; i++) {
    particles[i] = createParticle(variant, true);
  }
  // Draw far-to-near so foreground bokeh and crystals layer naturally on top
  particles.sort((a, b) => a.layer - b.layer);
}

// ---------------------------------------------------------------------------
// Pointer breeze tracking (active only for the `interactive` variant)
// ---------------------------------------------------------------------------

function onPointerMove(e: PointerEvent) {
  const now = performance.now();
  if (pointer.active) {
    const dt = Math.max((now - pointer.lastTime) / 1000, 0.008);
    const instVx = clamp((e.clientX - pointer.lastX) / dt, -900, 900);
    const instVy = clamp((e.clientY - pointer.lastY) / dt, -900, 900);
    pointer.vx = pointer.vx * 0.55 + instVx * 0.45;
    pointer.vy = pointer.vy * 0.55 + instVy * 0.45;
  }
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.lastX = e.clientX;
  pointer.lastY = e.clientY;
  pointer.lastTime = now;
  pointer.active = true;
}

function onPointerLeave() {
  pointer.active = false;
}

function syncPointerListener() {
  const shouldListen = !!canvasRef.value && ui.snowVariant === 'interactive';
  if (shouldListen && !isPointerListening) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    isPointerListening = true;
  } else if (!shouldListen && isPointerListening) {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerleave', onPointerLeave);
    pointer.active = false;
    pointer.vx = 0;
    pointer.vy = 0;
    isPointerListening = false;
  }
}

// ---------------------------------------------------------------------------
// Sizing & lifecycle
// ---------------------------------------------------------------------------

function resizeCanvas() {
  const canvas = canvasRef.value;
  if (!canvas) return;

  width = window.innerWidth;
  height = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = Math.max(1, Math.floor(width * dpr));
  canvas.height = Math.max(1, Math.floor(height * dpr));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Smoothly reconcile particle count after viewport size changes
  const desired = getTargetCount(ui.snowVariant);
  if (particles.length === 0) {
    seedParticles(ui.snowVariant);
  } else if (particles.length < desired) {
    while (particles.length < desired) {
      particles.push(createParticle(ui.snowVariant, true));
    }
    particles.sort((a, b) => a.layer - b.layer);
  } else if (particles.length > desired + 15) {
    particles.length = desired;
  }
}

function handleVisibilityChange() {
  isTabHidden = document.hidden;
  if (!isTabHidden && canvasRef.value && rafId === null) {
    lastTimestamp = performance.now();
    rafId = requestAnimationFrame(renderFrame);
  }
}

// ---------------------------------------------------------------------------
// Main animation loop
// ---------------------------------------------------------------------------

function renderFrame(timestamp: number) {
  if (!ctx || !sprites || !canvasRef.value) {
    rafId = null;
    return;
  }

  if (isTabHidden) {
    rafId = null;
    return;
  }

  const dt = lastTimestamp ? Math.min((timestamp - lastTimestamp) / 1000, 0.05) : 0.016;
  lastTimestamp = timestamp;
  elapsed += dt;

  const variant = ui.snowVariant;
  const g = ctx;
  g.clearRect(0, 0, width, height);

  // Decay pointer velocity smoothly when cursor pauses
  if (variant === 'interactive') {
    const pointerDecay = Math.exp(-6.5 * dt);
    pointer.vx *= pointerDecay;
    pointer.vy *= pointerDecay;
  }

  // Organic wind field for the `blizzard` variant
  let blizzardWindVx = 0;
  let blizzardGust = 0;
  if (variant === 'blizzard') {
    blizzardGust =
      0.55 +
      0.38 * Math.sin(elapsed * 0.48) * Math.cos(elapsed * 0.23) +
      0.22 * Math.sin(elapsed * 1.18 + 0.8);
    blizzardWindVx = 75 + Math.max(0, blizzardGust) * 195;
  }

  const extraDecay = Math.exp(-2.6 * dt);
  const pad = 70;

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const sway = Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp;

    let stepVx = p.vx + sway;
    let stepVy = p.vy;

    if (variant === 'blizzard') {
      stepVx += blizzardWindVx * p.windFactor;
      stepVy += Math.sin(elapsed * 1.4 + p.phase) * 18 * p.windFactor;
    } else if (variant === 'interactive' && pointer.active) {
      const dx = p.x - pointer.x;
      const dy = p.y - pointer.y;
      const distSq = dx * dx + dy * dy;
      const radius = 145;
      if (distSq > 0.5 && distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        const falloff = (1 - dist / radius) * (1 - dist / radius);
        const nx = dx / dist;
        const ny = dy / dist;
        const pointerSpeed = Math.hypot(pointer.vx, pointer.vy);
        const pushStrength = (55 + Math.min(pointerSpeed, 600) * 0.42) * falloff * dt * 6;

        // Soft radial cushion + cursor wake + gentle tangential swirl
        p.extraVx += (nx * pushStrength + pointer.vx * 0.48 * falloff * dt * 6 - ny * pushStrength * 0.28);
        p.extraVy += (ny * pushStrength * 0.65 + pointer.vy * 0.34 * falloff * dt * 6 + nx * pushStrength * 0.18);
        p.extraVx = clamp(p.extraVx, -340, 340);
        p.extraVy = clamp(p.extraVy, -240, 260);
      }
    }

    if (p.extraVx !== 0 || p.extraVy !== 0) {
      stepVx += p.extraVx;
      stepVy += p.extraVy;
      p.extraVx *= extraDecay;
      p.extraVy *= extraDecay;
      if (Math.abs(p.extraVx) < 0.2) p.extraVx = 0;
      if (Math.abs(p.extraVy) < 0.2) p.extraVy = 0;
    }

    p.x += stepVx * dt;
    p.y += stepVy * dt;

    if (p.kind === 'crystal') {
      p.rotation += p.rotSpeed * dt;
    }

    // Wrap smoothly around all viewport boundaries
    if (p.y > height + pad) {
      p.y = -p.size - rand(4, 30);
      p.x = rand(-pad * 0.5, width + pad * 0.5);
      p.extraVx = 0;
      p.extraVy = 0;
    } else if (p.y < -pad - p.size) {
      p.y = height + p.size;
    }

    if (p.x > width + pad) {
      p.x = -p.size - rand(0, 20);
      if (variant === 'blizzard') p.y = rand(-20, height);
    } else if (p.x < -pad - p.size) {
      p.x = width + p.size + rand(0, 20);
    }

    // Subtle shimmer / breathing alpha
    const shimmer =
      variant === 'bokeh'
        ? 0.78 + 0.22 * Math.sin(elapsed * p.twinkleFreq + p.phase)
        : 0.86 + 0.14 * Math.sin(elapsed * p.twinkleFreq + p.phase);
    const alpha = clamp(p.baseAlpha * shimmer, 0, 1);

    g.globalAlpha = alpha;

    if (p.kind === 'crystal') {
      const sprite = sprites.crystals[p.spriteIdx % sprites.crystals.length];
      // Gentle 3D tumble illusion via horizontal cosine foreshortening
      const tumbleScaleX = variant === 'crystals' ? 0.58 + 0.42 * Math.cos(elapsed * p.tumbleFreq + p.tumblePhase) : 1;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rotation);
      g.scale(tumbleScaleX, 1);
      g.drawImage(sprite, -p.size / 2, -p.size / 2, p.size, p.size);
      g.restore();
    } else if (p.kind === 'bokeh') {
      const sprite = sprites.bokeh[p.spriteIdx % sprites.bokeh.length];
      g.drawImage(sprite, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    } else if (variant === 'blizzard' && p.layer >= 1) {
      const speed = Math.hypot(stepVx, stepVy);
      const stretch = 1 + clamp((speed - 120) / 230, 0, 1.55);
      const angle = Math.atan2(stepVy, stepVx);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(angle);
      g.drawImage(
        sprites.soft,
        (-p.size * stretch) / 2,
        (-p.size * 0.7) / 2,
        p.size * stretch,
        p.size * 0.7
      );
      g.restore();
    } else {
      const sprite = p.kind === 'crisp' ? sprites.crisp : sprites.soft;
      g.drawImage(sprite, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }

  g.globalAlpha = 1;
  rafId = requestAnimationFrame(renderFrame);
}

function startOverlay() {
  if (!canvasRef.value) return;
  rebuildSprites();
  resizeCanvas();
  seedParticles(ui.snowVariant);
  syncPointerListener();

  if (!isLifecycleBound) {
    window.addEventListener('resize', resizeCanvas, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    isLifecycleBound = true;
  }

  if (rafId === null && !isTabHidden) {
    lastTimestamp = performance.now();
    rafId = requestAnimationFrame(renderFrame);
  }
}

function stopOverlay() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (isLifecycleBound) {
    window.removeEventListener('resize', resizeCanvas);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    isLifecycleBound = false;
  }
  syncPointerListener();
  particles = [];
  ctx = null;
}

watch(
  canvasRef,
  (el) => {
    if (el) startOverlay();
    else stopOverlay();
  },
  { flush: 'post', immediate: true }
);

watch(
  () => ui.snowVariant,
  (variant) => {
    if (!canvasRef.value) return;
    seedParticles(variant);
    syncPointerListener();
  }
);

watch(
  () => ui.isDark,
  () => {
    if (!canvasRef.value) return;
    rebuildSprites();
  }
);

onUnmounted(() => {
  stopOverlay();
});
</script>

<template>
  <Teleport to="body">
    <Transition name="snow-fade">
      <div v-if="ui.isSnowEnabled" class="snow-overlay" aria-hidden="true">
        <canvas
          ref="canvasRef"
          class="snow-canvas"
          :style="{ opacity: ui.snowOpacity }"
        ></canvas>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.snow-overlay {
  position: fixed;
  inset: 0;
  pointer-events: none;
  user-select: none;
  z-index: 99995;
  overflow: hidden;

  @media print {
    display: none !important;
  }
}

.snow-canvas {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  transition: opacity 0.12s linear;
}

.snow-fade-enter-active,
.snow-fade-leave-active {
  transition: opacity 0.35s ease;
}

.snow-fade-enter-from,
.snow-fade-leave-to {
  opacity: 0;
}
</style>
