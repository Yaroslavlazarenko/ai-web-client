// useImageEditor — canvas-based image editor (freehand draw, crop, undo) with mouse and
// touch support. Maps screen coordinates to canvas coordinates accounting for DPI/zoom,
// draws Bresenham-style brush strokes with rounded caps, offers 8 crop handles plus a move
// region, keeps an undo history of data-URL snapshots, and exports via getBase64Data().
import { ref, watch, type Ref } from 'vue';
import type { Attachment } from '../types/chat';
import { compactString } from '../utils/base64';

export function useImageEditor(canvasRef: Ref<HTMLCanvasElement | null>) {
    const mode = ref<'draw' | 'crop'>('draw');
    const color = ref('#ff3b30');
    const brushSize = ref(4);
    const history = ref<string[]>([]);

    const isCropping = ref(false);
    const cropStart = ref({ x: 0, y: 0 });
    const cropEnd = ref({ x: 0, y: 0 });
    const activeHandle = ref<string | null>(null);

    let ctx: CanvasRenderingContext2D | null = null;
    let isDrawing = false;
    let lastX = 0;
    let lastY = 0;

    const saveHistoryState = () => {
        if (canvasRef.value) history.value.push(canvasRef.value.toDataURL());
    };

    const initCanvas = (file: Attachment) => {
        if (!canvasRef.value) return;
        history.value = [];
        mode.value = 'draw';
        clearCrop();

        const img = new Image();
        img.onload = () => {
            const canvas = canvasRef.value!;
            ctx = canvas.getContext('2d');
            if (!ctx) return;

            canvas.width = img.width;
            canvas.height = img.height;
            ctx.drawImage(img, 0, 0);
            saveHistoryState();
        };
        img.src = `data:${file.mimeType || 'image/jpeg'};base64,${file.content}`;
    };

    const getCoordinates = (e: MouseEvent | TouchEvent) => {
        if (!canvasRef.value) return { x: 0, y: 0 };
        const rect = canvasRef.value.getBoundingClientRect();
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

        const scaleX = canvasRef.value.width / rect.width;
        const scaleY = canvasRef.value.height / rect.height;

        return {
            x: (clientX - rect.left) * scaleX,
            y: (clientY - rect.top) * scaleY
        };
    };

    watch(mode, (newMode) => {
        if (newMode === 'crop' && canvasRef.value) {
            // Initialize the crop box to the canvas size if it has not been created yet
            if (cropStart.value.x === cropEnd.value.x) {
                const w = canvasRef.value.width;
                const h = canvasRef.value.height;
                const margin = Math.min(w, h) * 0.1; // 10% margin
                cropStart.value = { x: margin, y: margin };
                cropEnd.value = { x: w - margin, y: h - margin };
            }
        } else {
            clearCrop();
        }
    });

    const getHandleAtPosition = (x: number, y: number) => {
        if (!canvasRef.value) return null;
        // Compute the grab radius of the handles in canvas coordinates.
        // Since the canvas may be large, we scale a fixed on-screen size into canvas units.
        const rect = canvasRef.value.getBoundingClientRect();
        const scale = canvasRef.value.width / rect.width;
        const handleRadius = 25 * scale; // 25px on screen

        const minX = Math.min(cropStart.value.x, cropEnd.value.x);
        const maxX = Math.max(cropStart.value.x, cropEnd.value.x);
        const minY = Math.min(cropStart.value.y, cropEnd.value.y);
        const maxY = Math.max(cropStart.value.y, cropEnd.value.y);

        const handles = [
            { id: 'tl', x: minX, y: minY },
            { id: 'tr', x: maxX, y: minY },
            { id: 'bl', x: minX, y: maxY },
            { id: 'br', x: maxX, y: maxY },
            { id: 't', x: (minX + maxX) / 2, y: minY },
            { id: 'b', x: (minX + maxX) / 2, y: maxY },
            { id: 'l', x: minX, y: (minY + maxY) / 2 },
            { id: 'r', x: maxX, y: (minY + maxY) / 2 },
            { id: 'center', x: (minX + maxX) / 2, y: (minY + maxY) / 2 } // For moving the whole box
        ];

        for (const handle of handles) {
            const dist = handle.id === 'center' 
                ? (x > minX + handleRadius && x < maxX - handleRadius && y > minY + handleRadius && y < maxY - handleRadius ? 0 : Infinity)
                : Math.hypot(handle.x - x, handle.y - y);
            
            if (dist < handleRadius || handle.id === 'center' && dist === 0) {
                return handle.id;
            }
        }
        return null;
    };

    const startAction = (e: MouseEvent | TouchEvent) => {
        e.preventDefault();
        const { x, y } = getCoordinates(e);

        if (mode.value === 'draw') {
            isDrawing = true;
            lastX = x;
            lastY = y;
        } else if (mode.value === 'crop') {
            activeHandle.value = getHandleAtPosition(x, y);
            
            if (activeHandle.value) {
                isCropping.value = true;
                lastX = x;
                lastY = y;
            } else {
                // Start drawing a new crop box
                isCropping.value = true;
                activeHandle.value = 'new';
                cropStart.value = { x, y };
                cropEnd.value = { x, y };
            }
        }
    };

    const moveAction = (e: MouseEvent | TouchEvent) => {
        e.preventDefault();
        const { x, y } = getCoordinates(e);

        if (mode.value === 'draw' && isDrawing && ctx) {
            ctx.beginPath();
            ctx.moveTo(lastX, lastY);
            ctx.lineTo(x, y);
            ctx.strokeStyle = color.value;
            ctx.lineWidth = brushSize.value;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();
            lastX = x;
            lastY = y;
        } else if (mode.value === 'crop' && isCropping.value) {
            if (!canvasRef.value) return;
            const w = canvasRef.value.width;
            const h = canvasRef.value.height;
            const clampedX = Math.max(0, Math.min(w, x));
            const clampedY = Math.max(0, Math.min(h, y));

            if (activeHandle.value === 'new') {
                cropEnd.value = { x: clampedX, y: clampedY };
                return;
            }

            const dx = clampedX - lastX;
            const dy = clampedY - lastY;

            let sX = cropStart.value.x;
            let sY = cropStart.value.y;
            let eX = cropEnd.value.x;
            let eY = cropEnd.value.y;

            if (sX > eX) [sX, eX] = [eX, sX];
            if (sY > eY) [sY, eY] = [eY, sY];

            if (activeHandle.value === 'center') {
                const rectW = eX - sX;
                const rectH = eY - sY;
                let newSx = sX + dx;
                let newSy = sY + dy;
                
                // Constrain the box movement to the canvas bounds
                if (newSx < 0) newSx = 0;
                if (newSy < 0) newSy = 0;
                if (newSx + rectW > w) newSx = w - rectW;
                if (newSy + rectH > h) newSy = h - rectH;

                cropStart.value = { x: newSx, y: newSy };
                cropEnd.value = { x: newSx + rectW, y: newSy + rectH };
                lastX = x;
                lastY = y;
                return;
            }

            if (activeHandle.value?.includes('l')) sX = Math.min(eX - 10, Math.max(0, sX + dx));
            if (activeHandle.value?.includes('r')) eX = Math.max(sX + 10, Math.min(w, eX + dx));
            if (activeHandle.value?.includes('t')) sY = Math.min(eY - 10, Math.max(0, sY + dy));
            if (activeHandle.value?.includes('b')) eY = Math.max(sY + 10, Math.min(h, eY + dy));

            cropStart.value = { x: sX, y: sY };
            cropEnd.value = { x: eX, y: eY };
            lastX = clampedX;
            lastY = clampedY;
        }
    };

    const endAction = () => {
        if (mode.value === 'draw' && isDrawing) {
            isDrawing = false;
            saveHistoryState();
        } else if (mode.value === 'crop' && isCropping.value) {
            isCropping.value = false;
            activeHandle.value = null;
        }
    };

    const applyCrop = () => {
        if (!canvasRef.value || !ctx) return;
        const canvas = canvasRef.value;

        const startX = Math.min(cropStart.value.x, cropEnd.value.x);
        const startY = Math.min(cropStart.value.y, cropEnd.value.y);
        const width = Math.abs(cropEnd.value.x - cropStart.value.x);
        const height = Math.abs(cropEnd.value.y - cropStart.value.y);

        if (width < 10 || height < 10) {
            clearCrop();
            return;
        }

        const tempCanvas = document.createElement('canvas');
        const tempCtx = tempCanvas.getContext('2d');
        tempCanvas.width = width;
        tempCanvas.height = height;

        tempCtx?.drawImage(canvas, startX, startY, width, height, 0, 0, width, height);

        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(tempCanvas, 0, 0);

        mode.value = 'draw';
        clearCrop();
        saveHistoryState();
    };

    const clearCrop = () => {
        cropStart.value = { x: 0, y: 0 };
        cropEnd.value = { x: 0, y: 0 };
        activeHandle.value = null;
    };

    const undo = () => {
        if (history.value.length > 1) {
            history.value.pop();
            const prevData = history.value[history.value.length - 1];
            const img = new Image();
            img.onload = () => {
                const canvas = canvasRef.value!;
                canvas.width = img.width;
                canvas.height = img.height;
                ctx?.clearRect(0, 0, canvas.width, canvas.height);
                ctx?.drawImage(img, 0, 0);
            };
            img.src = prevData;
            clearCrop();
        }
    };

    const getBase64Data = (mimeType: string) => {
        if (!canvasRef.value) return null;
        return compactString(canvasRef.value.toDataURL(mimeType).split(',')[1]);
    };

    return {
        mode, color, history, cropStart, cropEnd,
        initCanvas, startAction, moveAction, endAction,
        applyCrop, clearCrop, undo, getBase64Data
    };
}