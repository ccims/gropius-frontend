import { createSharedComposable, useMediaQuery } from "@vueuse/core";

/** False on touch screens: what is only shown while pointing at an element has to be visible all the time there */
export const useCanHover = createSharedComposable(() => useMediaQuery("(hover: hover)"));
