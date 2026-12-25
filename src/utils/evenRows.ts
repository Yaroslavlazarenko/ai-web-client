// src/utils/evenRows.ts
import type { Virtualizer } from '@tanstack/vue-virtual';

/**
 * Options for a virtual list whose rows are nearly all of the same height.
 *
 * By default every new row is measured as it is added, which makes the browser lay out the
 * page once per row while scrolling. Here a row gets the usual height at first; its real one
 * comes from the ResizeObserver in the same frame, before anything is painted. `usual` is a
 * first guess and is replaced by the height that rows turn out to have.
 */
export function evenRows(usual: number) {
    let last = 0;
    return {
        estimateSize: () => usual,
        measureElement: (row: Element, entry: ResizeObserverEntry | undefined, list: Virtualizer<any, any>): number => {
            const height = Math.round(entry?.borderBoxSize?.[0]?.blockSize || 0);
            // Not measured yet, or the list is hidden: leave it as it is
            if (!height) return list.measurementsCache[list.indexFromElement(row)]?.size ?? usual;
            if (height === last) usual = height; // two in a row: not an exception
            last = height;
            return height;
        }
    };
}
