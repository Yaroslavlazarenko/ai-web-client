// useZoomPan — wheel-zoom + drag-pan and touch pinch-zoom for the media viewers. Zooms
// toward the cursor / pinch midpoint (not the element center), only pans once scaled above
// 1×, snaps back to 1.0 when zooming out near the bottom, and exposes a ready-to-bind
// `transformStyle` CSS string. A `getIsActive` callback gates whether zoom is currently
// allowed (e.g. only while a modal is open).
// src/composables/useZoomPan.ts
import { ref, computed, watch, onUnmounted } from 'vue';

export function useZoomPan(getIsActive: () => boolean, options: { allowSingleFingerPan?: boolean } = {}) {
    const scale = ref(1);
    const translateX = ref(0);
    const translateY = ref(0);
    const isDragging = ref(false);

    let startX = 0;
    let startY = 0;
    
    // For touch pinch-to-zoom
    let initialPinchDistance = 0;
    let initialPinchScale = 1;

    const reset = () => {
        scale.value = 1;
        translateX.value = 0;
        translateY.value = 0;
        isDragging.value = false;
        initialPinchDistance = 0;
        initialPinchScale = 1;
    };

    const handleWheel = (e: WheelEvent) => {
        if (!getIsActive() || (!e.ctrlKey && !e.metaKey)) return;

        e.preventDefault();
        e.stopPropagation();

        const zoomFactor = 0.15;
        const direction = e.deltaY < 0 ? 1 : -1;

        let newScale = scale.value * (1 + direction * zoomFactor);

        if (direction === -1 && newScale <= 1.1) {
            newScale = 1;
        }

        newScale = Math.min(Math.max(newScale, 1), 15);

        if (newScale === 1) {
            translateX.value = 0;
            translateY.value = 0;
            scale.value = 1;
            return;
        }

        const ratio = newScale / scale.value;
        const target = e.currentTarget as HTMLElement;

        let centerX, centerY;
        if (target && target.getBoundingClientRect) {
            const rect = target.getBoundingClientRect();
            centerX = rect.left + rect.width / 2;
            centerY = rect.top + rect.height / 2;
        } else {
            centerX = window.innerWidth / 2;
            centerY = window.innerHeight / 2;
        }

        const mouseX = e.clientX - centerX;
        const mouseY = e.clientY - centerY;

        translateX.value = mouseX - (mouseX - translateX.value) * ratio;
        translateY.value = mouseY - (mouseY - translateY.value) * ratio;
        scale.value = newScale;
    };

    const startDrag = (e: MouseEvent | TouchEvent) => {
        if (scale.value <= 1) return;

        isDragging.value = true;
        
        let clientX, clientY;
        if ('touches' in e) {
            if (e.touches.length === 2 && !options.allowSingleFingerPan) return;
            clientX = e.touches[0].clientX;
            clientY = e.touches[0].clientY;
        } else {
            clientX = e.clientX;
            clientY = e.clientY;
        }
        
        startX = clientX - translateX.value;
        startY = clientY - translateY.value;
    };

    const onDrag = (e: MouseEvent | TouchEvent) => {
        if (!isDragging.value) return;
        
        let clientX, clientY;
        if ('touches' in e) {
             if (e.touches.length === 2 && !options.allowSingleFingerPan) return;
             clientX = e.touches[0].clientX;
             clientY = e.touches[0].clientY;
        } else {
             clientX = e.clientX;
             clientY = e.clientY;
        }
        
        translateX.value = clientX - startX;
        translateY.value = clientY - startY;
    };

    const stopDrag = () => {
        isDragging.value = false;
    };
    
    // --- Touch events for pinch-to-zoom (Mobile) ---
    const handleTouchStart = (e: TouchEvent) => {
        if (!getIsActive()) return;
        if (e.touches.length === 2) {
            // Pinch started
            e.preventDefault();
            initialPinchDistance = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            initialPinchScale = scale.value;
        } else if (e.touches.length === 1 && scale.value > 1 && options.allowSingleFingerPan) {
            // Allow single finger pan when zoomed in if allowed
            startDrag(e);
        }
    };
    
    const handleTouchMove = (e: TouchEvent) => {
        if (!getIsActive()) return;
        
        if (e.touches.length === 2) {
            e.preventDefault();
            // Two fingers: Pinch to zoom OR Pan
            const currentDistance = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            
            // Calculate pinch zoom
            if (initialPinchDistance > 0) {
                const distanceRatio = currentDistance / initialPinchDistance;
                let newScale = initialPinchScale * distanceRatio;
                newScale = Math.min(Math.max(newScale, 1), 15);
                
                if (newScale === 1) {
                    translateX.value = 0;
                    translateY.value = 0;
                    scale.value = 1;
                } else {
                    // Zoom towards the center of the pinch
                    const centerX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                    const centerY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                    
                    const ratio = newScale / scale.value;
                    const target = e.currentTarget as HTMLElement;
            
                    let containerCenterX = window.innerWidth / 2, containerCenterY = window.innerHeight / 2;
                    if (target && target.getBoundingClientRect) {
                        const rect = target.getBoundingClientRect();
                        containerCenterX = rect.left + rect.width / 2;
                        containerCenterY = rect.top + rect.height / 2;
                    }
            
                    const mouseX = centerX - containerCenterX;
                    const mouseY = centerY - containerCenterY;
            
                    translateX.value = mouseX - (mouseX - translateX.value) * ratio;
                    translateY.value = mouseY - (mouseY - translateY.value) * ratio;
                    scale.value = newScale;
                }
            }
            
            // Allow 2-finger panning simultaneously
            if (!isDragging.value) {
                 isDragging.value = true;
                 const centerX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                 const centerY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                 startX = centerX - translateX.value;
                 startY = centerY - translateY.value;
            } else {
                 const centerX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                 const centerY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                 translateX.value = centerX - startX;
                 translateY.value = centerY - startY;
            }
        } else if (e.touches.length === 1 && isDragging.value && options.allowSingleFingerPan) {
             onDrag(e);
        }
    };
    
    const handleTouchEnd = (e: TouchEvent) => {
        if (!getIsActive()) return;
        if (e.touches.length < 2) {
            initialPinchDistance = 0;
        }
        if (e.touches.length === 0) {
            stopDrag();
        }
    };

    const transformStyle = computed(() => ({
        transform: `translate(${translateX.value}px, ${translateY.value}px) scale(${scale.value})`,
        transition: isDragging.value ? 'none' : 'transform 0.1s ease-out'
    }));

    const globalWheelHandler = (e: WheelEvent) => {
        if (getIsActive() && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
        }
    };

    watch(getIsActive, (isActive) => {
        if (isActive) {
            window.addEventListener('wheel', globalWheelHandler, { passive: false });
        } else {
            window.removeEventListener('wheel', globalWheelHandler);
            reset();
        }
    }, { immediate: true });

    onUnmounted(() => {
        window.removeEventListener('wheel', globalWheelHandler);
    });

    return {
        scale, translateX, translateY, isDragging,
        handleWheel, startDrag, onDrag, stopDrag, reset, transformStyle,
        handleTouchStart, handleTouchMove, handleTouchEnd
    };
}