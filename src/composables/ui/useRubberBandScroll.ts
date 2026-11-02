import { ref, onMounted, onUnmounted, type Ref } from 'vue';

/**
 * useRubberBandScroll
 * Adds physics-based rubber-band overscroll stretch effect (iOS/macOS style)
 * to scrollable containers on both wheel (trackpad/mouse) and touch events.
 */
export function useRubberBandScroll(
  scrollContainerRef: Ref<HTMLElement | null>,
  contentContainerRef?: Ref<HTMLElement | null>
) {
  const offsetY = ref(0);
  const isStretching = ref(false);

  let currentY = 0;
  let targetY = 0;
  let rafId: number | null = null;
  let wheelTimeout: any = null;

  // Touch tracking
  let touchStartY = 0;
  let isTouching = false;

  const SPRING_TENSION = 0.18; // Spring return speed
  const FRICTION = 0.72; // Resistance dampening
  const MAX_STRETCH = 120; // Max stretch in pixels

  function applyDampening(delta: number): number {
    // Logarithmic/resistance curve for stretching
    const sign = Math.sign(delta);
    const abs = Math.abs(delta);
    return sign * (1 - Math.exp(-abs / 200)) * MAX_STRETCH;
  }

  function startSpringAnimation() {
    if (rafId !== null) return;

    function step() {
      // Spring physics: move currentY toward targetY (0)
      const diff = targetY - currentY;
      if (Math.abs(diff) < 0.3) {
        currentY = targetY;
        offsetY.value = currentY;
        isStretching.value = false;
        rafId = null;
        applyTransform(0);
        return;
      }

      currentY += diff * SPRING_TENSION;
      offsetY.value = currentY;
      applyTransform(currentY);

      rafId = requestAnimationFrame(step);
    }

    rafId = requestAnimationFrame(step);
  }

  function applyTransform(y: number) {
    const el = contentContainerRef?.value || scrollContainerRef.value;
    if (!el) return;

    if (y === 0) {
      el.style.transform = '';
      el.style.transformOrigin = '';
    } else {
      // Slight scaleY creates an authentic tactile stretch feel
      const stretchRatio = 1 + Math.abs(y) / 2500;
      el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scaleY(${stretchRatio.toFixed(4)})`;
      el.style.transformOrigin = y > 0 ? 'top center' : 'bottom center';
    }
  }

  // Handle Wheel / Trackpad overscroll
  function onWheel(e: WheelEvent) {
    const container = scrollContainerRef.value;
    if (!container) return;

    const atTop = container.scrollTop <= 1;
    const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;

    // Scrolling up at top boundary
    const isOverscrollingTop = atTop && e.deltaY < 0;
    // Scrolling down at bottom boundary
    const isOverscrollingBottom = atBottom && e.deltaY > 0;

    if (isOverscrollingTop || isOverscrollingBottom || isStretching.value) {
      // Accumulate delta with dampening
      targetY -= e.deltaY * 0.45;
      targetY = Math.max(-MAX_STRETCH, Math.min(MAX_STRETCH, targetY));

      currentY = targetY;
      offsetY.value = currentY;
      isStretching.value = true;
      applyTransform(currentY);

      // Debounce spring back to 0 once user stops scrolling
      clearTimeout(wheelTimeout);
      wheelTimeout = setTimeout(() => {
        targetY = 0;
        startSpringAnimation();
      }, 70);
    }
  }

  // Handle Touch overscroll
  function onTouchStart(e: TouchEvent) {
    if (e.touches.length !== 1) return;
    touchStartY = e.touches[0].clientY;
    isTouching = true;
  }

  function onTouchMove(e: TouchEvent) {
    if (!isTouching || e.touches.length !== 1) return;
    const container = scrollContainerRef.value;
    if (!container) return;

    const touchY = e.touches[0].clientY;
    const deltaY = touchY - touchStartY;

    const atTop = container.scrollTop <= 1;
    const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;

    if ((atTop && deltaY > 0) || (atBottom && deltaY < 0)) {
      isStretching.value = true;
      targetY = applyDampening(deltaY);
      currentY = targetY;
      offsetY.value = currentY;
      applyTransform(currentY);
    }
  }

  function onTouchEnd() {
    if (!isTouching) return;
    isTouching = false;
    targetY = 0;
    startSpringAnimation();
  }

  onMounted(() => {
    const container = scrollContainerRef.value;
    if (!container) return;

    container.addEventListener('wheel', onWheel, { passive: true });
    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: true });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onTouchEnd, { passive: true });
  });

  onUnmounted(() => {
    if (rafId !== null) cancelAnimationFrame(rafId);
    clearTimeout(wheelTimeout);

    const container = scrollContainerRef.value;
    if (!container) return;

    container.removeEventListener('wheel', onWheel);
    container.removeEventListener('touchstart', onTouchStart);
    container.removeEventListener('touchmove', onTouchMove);
    container.removeEventListener('touchend', onTouchEnd);
    container.removeEventListener('touchcancel', onTouchEnd);
  });

  return {
    offsetY,
    isStretching
  };
}
