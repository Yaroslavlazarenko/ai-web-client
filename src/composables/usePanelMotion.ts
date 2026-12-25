// usePanelMotion — opens and closes the two side panels without laying the chat out on every
// frame. While a panel moves it lies on top of the chat, and only transforms change, so the
// browser runs the whole movement on the compositor: it stays smooth even while the main
// thread is busy. The layout changes once: before a panel leaves, or after it has arrived.
//
// States of a panel (the `data-state` attribute, styled in `assets/motion.css`):
//   closed — hidden and out of reach, but still laid out, so opening it again costs nothing
//   moving — on top of the chat, moved by an animation
//   open   — part of the layout (on phones it stays on top)
//
// Parts of the chat that have to follow a panel carry `data-slide`:
//   center — centred in the free width, moves by half of the panel
//   start / end — sticks to the left / right edge of the free width
// Parts with `data-slide-fit` get their final width before the panel starts to open, so that
// their text does not wrap again when it has arrived. The attribute is empty or a selector of
// the part inside that wraps. That part has `--slide-max` (its greatest width, in rem) and
// `max-width: min(<the same>, var(--slide-room, 100%))`. With `data-slide-shared` the part has
// neighbours in its row and gives way to them: `max-width: var(--slide-room, none)`.
// `data-slide-keep="right"`: goes on from its right edge instead of its left one.
import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue';

export type PanelSide = 'left' | 'right';

interface Panel {
    side: PanelSide;
    el: Ref<HTMLElement | null>;
    backdrop: Ref<HTMLElement | null>;
    hasContent: Ref<boolean>;
    isOpen: () => boolean;
    state: 'closed' | 'moving' | 'open';
    /** How far the panel is out: 0 = closed, 1 = open. */
    progress: number;
    from: number;
    to: number;
    width: number;
}

const DURATION = 240;
const EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

const panels: Partial<Record<PanelSide, Panel>> = {};
let animations: Animation[] = [];
let fitted: HTMLElement[] = [];
let isScheduled = false;
let shiftFrom = 0;    // vertical distance the messages still have to travel, see `shiftMessages`
let pendingShift = 0;
let resized: Panel | null = null; // the panel whose edge is being dragged without layout
let liftLimit = 0;                // up to this width it can be, see `startResize`
const RESIZE_RANGE = 1000;
let liftTimer = 0;
const layoutListeners = new Set<() => void>();

/** On phones the panels cover the chat instead of pushing it aside. */
const isOverlay = () => window.matchMedia('(max-width: 48rem)').matches;

const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
const mix = (from: number, to: number, t: number) => from + (to - from) * t;
const mounted = () => (Object.values(panels) as Panel[]).filter(p => p.el.value);

const slides = () => Array.from(document.querySelectorAll<HTMLElement>('[data-slide]'));

/** Parts that are about to move get their own layers, which is most of the work before the
 *  first frame. They are given back when the movement ends, or if none follows. */
const lift = () => {
    clearTimeout(liftTimer);
    for (const el of slides()) el.setAttribute('data-lifted', '');
    liftTimer = window.setTimeout(() => { if (!animations.length) drop(); }, 1000);
};
const drop = () => {
    clearTimeout(liftTimer);
    for (const el of slides()) el.removeAttribute('data-lifted');
};

const setState = (panel: Panel, state: Panel['state']) => {
    panel.state = state;
    if (panel.el.value) panel.el.value.dataset.state = state;
};

/** Offset of a panel from its open position. */
const panelOffset = (panel: Panel, progress: number) =>
    (panel.side === 'left' ? progress - 1 : 1 - progress) * panel.width;

const stopAnimations = () => {
    for (const animation of animations) {
        animation.onfinish = null;
        animation.cancel();
    }
    animations = [];
};

const clearFit = () => {
    for (const el of fitted) el.style.removeProperty('--slide-room');
    fitted = [];
};

const wrappingPart = (el: HTMLElement) =>
    el.dataset.slideFit ? el.querySelector<HTMLElement>(el.dataset.slideFit) : el;

/** The point of a part that has to go on from where it is, however wide the part becomes. */
const anchorOf = (el: HTMLElement) => {
    const { left, right } = (wrappingPart(el) ?? el).getBoundingClientRect();
    if (el.dataset.slide === 'end' || el.dataset.slideKeep === 'right') return right;
    return el.dataset.slide === 'center' && el.dataset.slideFit === undefined ? (left + right) / 2 : left;
};

/** The parts that wrap: each with its free width and the width it takes. */
const measureFit = () => Array.from(document.querySelectorAll<HTMLElement>('[data-slide-fit]')).flatMap(el => {
    const part = wrappingPart(el);
    if (!part) return [];
    const width = part.offsetWidth;
    if (el.hasAttribute('data-slide-shared')) return [{ el, room: width, width, spare: Infinity }];
    const row = part.parentElement!;
    const style = getComputedStyle(row);
    const room = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    // How much narrower the row can get before the part does
    const spare = room - parseFloat(getComputedStyle(part).getPropertyValue('--slide-max')) * rem();
    return [{ el, room, width, spare }];
});

/** Give the content the width it will have once `taken` pixels belong to the panels. */
const fitContent = (taken: number) => {
    for (const { el, room, width } of measureFit()) {
        if (width <= room - taken) continue;
        el.style.setProperty('--slide-room', `${Math.max(0, room - taken)}px`);
        fitted.push(el);
    }
};

const play = (el: Element | null, from: Keyframe, to: Keyframe) => {
    if (!el) return;
    animations.push(el.animate([from, to], { duration: DURATION, easing: EASING, fill: 'both' }));
};

const settle = () => {
    clearFit();
    resized = null;
    for (const panel of mounted()) {
        if (panel.state !== 'moving') continue;
        panel.progress = panel.to;
        setState(panel, panel.to ? 'open' : 'closed');
    }
    shiftFrom = 0;
    document.querySelector('.chat-window')?.removeAttribute('data-sliding');
    stopAnimations();
    drop();
};

const run = () => {
    isScheduled = false;
    resized = null;

    // Where everything is right now: a movement can be reversed halfway
    const t = animations[0]?.effect?.getComputedTiming().progress ?? 1;
    const all = mounted();
    for (const panel of all) if (panel.state === 'moving' && animations.length) panel.progress = mix(panel.from, panel.to, t);
    const shift = mix(shiftFrom, 0, t) + pendingShift;
    pendingShift = 0;

    const moving = all.filter(p => p.state === 'moving' || p.progress !== Number(p.isOpen()));
    if (!moving.length && Math.abs(shift) < 1) return;

    for (const panel of moving) panel.width = panel.el.value!.offsetWidth;
    const pushing = isOverlay() ? [] : moving;
    const parts = slides();
    const before = pushing.length ? parts.map(anchorOf) : [];
    stopAnimations();
    clearFit();
    for (const panel of moving) {
        panel.from = panel.progress;
        panel.to = Number(panel.isOpen());
        setState(panel, 'moving');
    }
    shiftFrom = shift;

    // Moved to the right by an opening left panel, to the left by a right one
    const start = pushing.reduce((sum, p) => sum + (p.side === 'left' ? p.to * p.width : 0), 0);
    const end = -pushing.reduce((sum, p) => sum + (p.side === 'right' ? p.to * p.width : 0), 0);
    const to = { start, end, center: (start + end) / 2 };
    if (start - end) fitContent(start - end);
    const after = pushing.length ? parts.map(anchorOf) : [];

    for (const panel of moving) {
        play(panel.el.value,
            { transform: `translate3d(${panelOffset(panel, panel.from)}px, 0, 0)` },
            { transform: `translate3d(${panelOffset(panel, panel.to)}px, 0, 0)` });
        if (isOverlay()) play(panel.backdrop.value, { opacity: panel.from }, { opacity: panel.to });
    }
    document.querySelector('.chat-window')?.setAttribute('data-sliding', '');
    parts.forEach((el, i) => {
        const x = pushing.length ? before[i] - after[i] : 0;
        const y = el.hasAttribute('data-slide-messages') ? shift : 0;
        const target = to[el.dataset.slide as keyof typeof to];
        if (Math.abs(x - target) < 0.5 && !y && !target) return;
        play(el,
            { transform: `translate3d(${x}px, ${y}px, 0)` },
            { transform: `translate3d(${target}px, 0, 0)` });
    });
    if (pushing.length) layoutListeners.forEach(tell => tell());
    if (animations.length) animations[0].onfinish = settle;
    else settle();
};

/** Both panels and the messages can change in one update: start them as one movement. */
const schedule = () => {
    if (isScheduled) return;
    isScheduled = true;
    queueMicrotask(run);
};

/**
 * Register a side panel. Bind `el` to its wrapper and `backdrop` to the dimmed area behind it
 * on phones, and render the content only when `hasContent` is set: it is created on first use
 * and kept from then on.
 */
export function usePanelMotion(side: PanelSide, isOpen: () => boolean) {
    const el = ref<HTMLElement | null>(null);
    const backdrop = ref<HTMLElement | null>(null);
    const hasContent = ref(isOpen());
    const panel: Panel = { side, el, backdrop, hasContent, isOpen, state: 'closed', progress: 0, from: 0, to: 0, width: 0 };

    // The wrapper may appear later than the component that owns it (App shows a loading screen)
    watch(el, (now) => {
        if (!now) return;
        panel.progress = Number(isOpen());
        setState(panel, panel.progress ? 'open' : 'closed');
    }, { flush: 'post' });

    watch(isOpen, (open) => {
        schedule();
        if (!open || hasContent.value) return;
        // Let the empty panel start to move first: creating the content takes longer than a
        // frame, and a movement that has begun is not held up by it
        requestAnimationFrame(() => setTimeout(() => { hasContent.value = true; }));
    }, { flush: 'post' });

    onMounted(() => { panels[side] = panel; });
    onUnmounted(() => {
        settle();
        if (panels[side] === panel) delete panels[side];
    });

    return { el, backdrop, hasContent };
}

/** Create the content of a panel in advance: when the mouse is over its button, or in an idle
 *  moment. Not when a finger touches the button, that would hold up the start. */
export const warmPanel = (side: PanelSide, event?: PointerEvent) => {
    if (event?.pointerType === 'touch') return;
    const panel = panels[side];
    if (panel) panel.hasContent.value = true;
};

/** The button is pressed: have the layers ready by the time it is released. */
export const readyPanels = () => {
    if (!isOverlay() && !animations.length) lift();
};

/** Let an open panel follow the finger; `distance` is how far it is pulled towards its edge. */
export const dragPanel = (side: PanelSide, distance: number) => {
    const panel = panels[side];
    if (!panel?.el.value || !panel.isOpen()) return;
    if (panel.state === 'moving') settle();
    panel.width = panel.width || panel.el.value.offsetWidth;
    panel.progress = Math.min(1, Math.max(0, 1 - distance / panel.width));
    panel.el.value.style.transform = `translate3d(${panelOffset(panel, panel.progress)}px, 0, 0)`;
    if (panel.backdrop.value) panel.backdrop.value.style.opacity = String(panel.progress);
};

/** The finger is lifted: go on from here to where the store says the panel belongs. */
export const releasePanel = (side: PanelSide) => {
    const panel = panels[side];
    if (!panel?.el.value) return;
    panel.el.value.style.transform = '';
    if (panel.backdrop.value) panel.backdrop.value.style.opacity = '';
    schedule();
};

/**
 * Dragging the edge of an open panel. As long as the chat column keeps its full width, a new
 * panel width only moves it aside: that needs no layout, so the panel is lifted out of the
 * flow and the chat follows by transforms. Only when the column has to get narrower is the
 * page laid out for every step.
 */
export const startResize = (side: PanelSide) => {
    const panel = panels[side];
    if (!panel?.el.value || isOverlay()) return;
    if (panel.state === 'moving') settle();
    const width = panel.el.value.offsetWidth;
    liftLimit = width + Math.min(...measureFit().map(part => part.spare));
    resizePanel(side, width);
};

export const resizePanel = (side: PanelSide, width: number) => {
    const panel = panels[side];
    if (!panel?.el.value) return;
    if (!(width <= liftLimit)) {
        if (resized) settle();
        requestAnimationFrame(() => layoutListeners.forEach(tell => tell()));
        return;
    }
    if (panel.state === 'open') {
        resized = panel;
        panel.from = panel.to = 1;
        setState(panel, 'moving');
        document.querySelector('.chat-window')?.setAttribute('data-sliding', '');
        // Paused animations whose time is the width of the panel in pixels
        const sign = side === 'left' ? 1 : -1;
        const share = { start: side === 'left' ? 1 : 0, center: 0.5, end: side === 'left' ? 0 : 1 };
        slides().forEach(el => {
            const by = sign * share[el.dataset.slide as keyof typeof share] * RESIZE_RANGE;
            if (!by) return;
            const animation = el.animate(
                [{ transform: 'translate3d(0, 0, 0)' }, { transform: `translate3d(${by}px, 0, 0)` }],
                { duration: RESIZE_RANGE, fill: 'both' });
            animation.pause();
            animations.push(animation);
        });
    }
    if (resized !== panel) return;
    panel.width = width;
    for (const animation of animations) animation.currentTime = width;
};

export const endResize = () => {
    if (resized) settle();
};

/** `tell` is called when the width of the chat has just changed because of a panel. */
export const onPanelLayout = (tell: () => void) => {
    layoutListeners.add(tell);
    onUnmounted(() => layoutListeners.delete(tell));
};

/** The messages were just moved up or down by a layout change (`by` pixels): let them glide. */
export const shiftMessages = (by: number) => {
    pendingShift -= by;
    schedule();
};
