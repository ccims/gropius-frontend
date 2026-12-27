import { computed, inject, toRaw, type ComputedRef } from "vue";
import { matchedRouteKey, useRoute } from "vue-router";

/**
 * Provides a parameter of the route of the current page.
 * When the user leaves the page, the route changes before the page is unmounted. The value then stays as it was, because the
 * parameter of the next page can have the same name but identify something else, e.g. a component instead of a project.
 *
 * @param name the name of the parameter
 * @returns the value of the parameter, undefined if the parameter is optional and not present
 */
export function useRouteParam<T extends string | undefined = string>(name: string): ComputedRef<T> {
    const route = useRoute();
    const page = toRaw(inject(matchedRouteKey, undefined)?.value);
    return computed<T>((previous) => {
        const left = page != undefined && !route.matched.some((record) => toRaw(record) === page);
        return left ? (previous as T) : (route.params[name] as T);
    });
}
