import { onMounted, onUnmounted, type Ref } from 'vue';

/**
 * useRubberBandScroll
 * Apple / iOS momentum bounce emulation for desktop trackpad & mouse wheel.
 * Instead of a jarring artificial "jump", it delivers a fluid, dampened deceleration curve.
 * When high-speed scrolling hits top/bottom, it smoothly absorbs the momentum using a critically
 * damped cubic-bezier spring, creating the authentic Apple edge-resistance feel.
 */
export function useRubberBandScroll(
  scrollContainerRef: Ref<HTMLElement | null>,
  contentContainerRef?: Ref<HTMLElement | null>
) {
  let currentOffset = 0;
  let targetOffset = 0;
  let velocity = 0;
  let animId: number | null = null;
  let decayTimer: any = null;

  // Track velocity of incoming wheel events
  let lastWheelTime = performance.now();
  let wheelVelocity = 0;

  const MAX_DISPLACEMENT = 32; // Crisp, subtle Apple-style edge displacement
  const SPRING_K = 0.24;       // Critical damping spring tension
  const DAMPING = 0.68;        // Energy dissipation factor

  function setTransform(px: number) {
    const target = contentContainerRef?.value || scrollContainerRef.value;
    if (!target) return;

    if (Math.abs(px) < 0.1) {
      target.style.transform = '';
      target.style.transition = '';
    } else {
      target.style.transform = `translate3d(0, ${px.toFixed(2)}px, 0)`;
    }
  }

  function startSpring() {
    if (animId !== null) return;

    function step() {
      // Critically damped spring simulation towards zero
      const force = -SPRING_K * currentOffset;
      velocity = (velocity + force) * DAMPING;
      currentOffset += velocity;

      setTransform(currentOffset);

      if (Math.abs(currentOffset) < 0.15 && Math.abs(velocity) < 0.15) {
        currentOffset = 0;
        velocity = 0;
        setTransform(0);
        animId = null;
        return;
      }

      animId = requestAnimationFrame(step);
    }

    animId = requestAnimationFrame(step);
  }

  function onWheel(e: WheelEvent) {
    const container = scrollContainerRef.value;
    if (!container) return;

    const now = performance.now();
    const dt = Math.max(1, now - lastWheelTime);
    lastWheelTime = now;

    // Filter trackpad horizontal swiping
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

    const atTop = container.scrollTop <= 0;
    const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;

    const hittingTop = atTop && e.deltaY < 0;
    const hittingBottom = atBottom && e.deltaY > 0;

    if (hittingTop || hittingBottom || currentOffset !== 0) {
      // Calculate instantaneous momentum
      wheelVelocity = -e.deltaY / dt;

      // Logarithmic Apple resistance curve: gets progressively stiffer as displacement grows
      const strain = Math.abs(currentOffset) / MAX_DISPLACEMENT;
      const resistance = Math.max(0.06, Math.pow(1 - Math.min(1, strain), 2));

      const delta = -e.deltaY * 0.15 * resistance;
      currentOffset = Math.max(-MAX_DISPLACEMENT, Math.min(MAX_DISPLACEMENT, currentOffset + delta));

      setTransform(currentOffset);

      // Smoothly spring back once user finishes scrolling
      clearTimeout(decayTimer);
      decayTimer = setTimeout(() => {
        velocity = wheelVelocity * 1.5;
        startSpring();
      }, 50);
    }
  }

  onMounted(() => {
    const container = scrollContainerRef.value;
    if (!container) return;
    container.addEventListener('wheel', onWheel, { passive: true });
  });

  onUnmounted(() => {
    if (animId !== null) cancelAnimationFrame(animId);
    clearTimeout(decayTimer);
    const container = scrollContainerRef.value;
    if (!container) return;
    container.removeEventListener('wheel', onWheel);
  });
}
