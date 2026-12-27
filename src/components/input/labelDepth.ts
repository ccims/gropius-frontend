import type { InjectionKey } from "vue";

/** In how many other inputs an input is nested, each of them leaves less width for its label */
export const labelDepth: InjectionKey<number> = Symbol("labelDepth");
