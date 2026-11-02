import { ref, onMounted, onUnmounted, type Ref } from 'vue';

/**
 * useRubberBandScroll
 * Physics-based rubber-band overscroll stretch effect with momentum inertia dampening.
 * When scrolling at high velocity and hitting the top or bottom boundary, the kinetic
 * momentum naturally transfers into an elastic stretch before smoothly springing back.
 */
export function useRubberBandScroll(
  scrollContainerRef: Ref<HTMLElement | null>,
  contentContainerRef?: Ref<HTMLElement | null>
) {
  const offsetY = ref(0);
  const isStretching = ref(false);

  let currentY = 0;
  let targetY = 0;
  let springVelocity = 0; // Kinetic momentum for spring physics
  let rafId: number | null = null;
  let wheelReleaseTimeout: any = null;

  // Velocity tracking during normal scrolling
  let lastScrollTop = 0;
  let lastScrollTime = performance.now();
  let scrollVelocity = 0; // px/ms

  // Touch velocity tracking
  let touchStartY = 0;
  let touchLastY = 0;
  let touchLastTime = performance.now();
  let touchVelocity = 0;
  let isTouching = false;

  // Physics constants
  const SPRING_TENSION = 0.08;   // Natural harmonic spring stiffness
  const SPRING_DAMPING = 0.76;   // Fluid resistance (braking friction)
  const MAX_STRETCH = 140;       // Max visual displacement limit

  function applyTransform(y: number) {
    const el = contentContainerRef?.value || scrollContainerRef.value;
    if (!el) return;

    if (Math.abs(y) < 0.05) {
      el.style.transform = '';
      el.style.transformOrigin = '';
    } else {
      // Elastic resistance: subtle scaleY accentuates the rubber stretch feel
      const stretchRatio = 1 + Math.abs(y) / 2200;
      el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scaleY(${stretchRatio.toFixed(4)})`;
      el.style.transformOrigin = y > 0 ? 'top center' : 'bottom center';
    }
  }

  function startPhysicsLoop() {
    if (rafId !== null) return;

    function step() {
      // Spring Force: Hooke's Law F = -k * x
      const displacement = currentY - targetY;
      const springForce = -SPRING_TENSION * displacement;

      // Apply force to velocity and dampen with friction
      springVelocity = (springVelocity + springForce) * SPRING_DAMPING;
      currentY += springVelocity;
      offsetY.value = currentY;

      applyTransform(currentY);

      // Stop loop when settled near rest position (targetY = 0, velocity ≈ 0)
      if (Math.abs(currentY - targetY) < 0.25 && Math.abs(springVelocity) < 0.25) {
        currentY = targetY;
        springVelocity = 0;
        offsetY.value = 0;
        isStretching.value = false;
        rafId = null;
        applyTransform(0);
        return;
      }

      rafId = requestAnimationFrame(step);
    }

    rafId = requestAnimationFrame(step);
  }

  // Track regular scrolling velocity to capture kinetic energy on collision with boundaries
  function onScroll() {
    const container = scrollContainerRef.value;
    if (!container) return;

    const now = performance.now();
    const dt = Math.max(1, now - lastScrollTime);
    const dy = container.scrollTop - lastScrollTop;

    // Smooth moving average for velocity (px / ms)
    const instantVelocity = dy / dt;
    scrollVelocity = scrollVelocity * 0.4 + instantVelocity * 0.6;

    lastScrollTop = container.scrollTop;
    lastScrollTime = now;

    // Check if high-speed scroll just collided with a boundary
    const atTop = container.scrollTop <= 0;
    const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;

    if (atTop && scrollVelocity < -0.35 && !isStretching.value) {
      // Upward inertia hit top boundary -> push into stretch
      const impactInertia = Math.min(MAX_STRETCH, Math.abs(scrollVelocity) * 45);
      springVelocity += impactInertia * 0.35;
      targetY = 0;
      isStretching.value = true;
      startPhysicsLoop();
    } else if (atBottom && scrollVelocity > 0.35 && !isStretching.value) {
      // Downward inertia hit bottom boundary -> push into stretch
      const impactInertia = Math.min(MAX_STRETCH, Math.abs(scrollVelocity) * 45);
      springVelocity -= impactInertia * 0.35;
      targetY = 0;
      isStretching.value = true;
      startPhysicsLoop();
    }
  }

  // Handle Wheel / Trackpad overscroll
  function onWheel(e: WheelEvent) {
    const container = scrollContainerRef.value;
    if (!container) return;

    const atTop = container.scrollTop <= 1;
    const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;

    const isOverscrollingTop = atTop && e.deltaY < 0;
    const isOverscrollingBottom = atBottom && e.deltaY > 0;

    if (isOverscrollingTop || isOverscrollingBottom || isStretching.value) {
      isStretching.value = true;

      // Transfer wheel delta into displacement with dynamic resistance
      const resistance = Math.max(0.12, 1 - Math.abs(currentY) / MAX_STRETCH);
      const impulse = -e.deltaY * 0.35 * resistance;
      currentY = Math.max(-MAX_STRETCH, Math.min(MAX_STRETCH, currentY + impulse));
      springVelocity = impulse * 0.5;

      offsetY.value = currentY;
      applyTransform(currentY);

      clearTimeout(wheelReleaseTimeout);
      wheelReleaseTimeout = setTimeout(() => {
        targetY = 0;
        startPhysicsLoop();
      }, 65);
    }
  }

  // Handle Touch gesture overscroll with momentum release
  function onTouchStart(e: TouchEvent) {
    if (e.touches.length !== 1) return;
    touchStartY = e.touches[0].clientY;
    touchLastY = touchStartY;
    touchLastTime = performance.now();
    touchVelocity = 0;
    isTouching = true;
  }

  function onTouchMove(e: TouchEvent) {
    if (!isTouching || e.touches.length !== 1) return;
    const container = scrollContainerRef.value;
    if (!container) return;

    const now = performance.now();
    const touchY = e.touches[0].clientY;
    const dt = Math.max(1, now - touchLastTime);
    const dy = touchY - touchLastY;

    touchVelocity = dy / dt; // Instantaneous finger velocity
    touchLastY = touchY;
    touchLastTime = now;

    const atTop = container.scrollTop <= 1;
    const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 1;

    const totalDeltaY = touchY - touchStartY;

    if ((atTop && totalDeltaY > 0) || (atBottom && totalDeltaY < 0) || isStretching.value) {
      isStretching.value = true;
      const resistance = Math.max(0.1, 1 - Math.abs(currentY) / MAX_STRETCH);
      currentY = Math.max(-MAX_STRETCH, Math.min(MAX_STRETCH, currentY + dy * 0.45 * resistance));
      offsetY.value = currentY;
      applyTransform(currentY);
    }
  }

  function onTouchEnd() {
    if (!isTouching) return;
    isTouching = false;

    // Transfer finger velocity on release into spring bounce momentum
    if (isStretching.value) {
      springVelocity = touchVelocity * 14;
      targetY = 0;
      startPhysicsLoop();
    }
  }

  onMounted(() => {
    const container = scrollContainerRef.value;
    if (!container) return;

    container.addEventListener('scroll', onScroll, { passive: true });
    container.addEventListener('wheel', onWheel, { passive: true });
    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: true });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onTouchEnd, { passive: true });
  });

  onUnmounted(() => {
    if (rafId !== null) cancelAnimationFrame(rafId);
    clearTimeout(wheelReleaseTimeout);

    const container = scrollContainerRef.value;
    if (!container) return;

    container.removeEventListener('scroll', onScroll);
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
