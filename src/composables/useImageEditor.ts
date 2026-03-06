import { ref, type Ref } from 'vue';
import type { Attachment } from '../types/chat';

export function useImageEditor(canvasRef: Ref<HTMLCanvasElement | null>) {
    const mode = ref<'draw' | 'crop'>('draw');
    const color = ref('#ff3b30');
    const brushSize = ref(4);
    const history = ref<string[]>([]);

    const isCropping = ref(false);
    const cropStart = ref({ x: 0, y: 0 });
    const cropEnd = ref({ x: 0, y: 0 });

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

    const startAction = (e: MouseEvent | TouchEvent) => {
        e.preventDefault();
        const { x, y } = getCoordinates(e);

        if (mode.value === 'draw') {
            isDrawing = true;
            lastX = x;
            lastY = y;
        } else if (mode.value === 'crop') {
            isCropping.value = true;
            cropStart.value = { x, y };
            cropEnd.value = { x, y };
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
            cropEnd.value = { x, y };
        }
    };

    const endAction = () => {
        if (mode.value === 'draw' && isDrawing) {
            isDrawing = false;
            saveHistoryState();
        } else if (mode.value === 'crop' && isCropping.value) {
            isCropping.value = false;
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

        clearCrop();
        saveHistoryState();
    };

    const clearCrop = () => {
        cropStart.value = { x: 0, y: 0 };
        cropEnd.value = { x: 0, y: 0 };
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
        }
    };

    const getBase64Data = (mimeType: string) => {
        if (!canvasRef.value) return null;
        return canvasRef.value.toDataURL(mimeType).split(',')[1];
    };

    return {
        mode, color, history, cropStart, cropEnd,
        initCanvas, startAction, moveAction, endAction,
        applyCrop, clearCrop, undo, getBase64Data
    };
}