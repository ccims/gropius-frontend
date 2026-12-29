import { computed, inject, toRaw, type ComputedRef } from "vue";
import { matchedRouteKey, type RouteRecordNormalized, useRoute } from "vue-router";

/**
 * Provides a parameter of the route of the current page.
 * When the user leaves the page, the route changes before the page is unmounted. The value then stays as it was, because the
 * parameter of the next page can have the same name but identify something else, e.g. a component instead of a project.
 * A page stays open if the next route shows the same components down to it, also if that is another entry of the routes.
 *
 * @param name the name of the parameter
 * @returns the value of the parameter, undefined if the parameter is optional and not present
 */
export function useRouteParam<T extends string | undefined = string>(name: string): ComputedRef<T> {
    const route = useRoute();
    const page = toRaw(inject(matchedRouteKey, undefined)?.value);
    const componentOf = (record?: RouteRecordNormalized) => toRaw(record?.components?.default);
    const depth = route.matched.findIndex((record) => toRaw(record) === page);
    const pageAndParents = route.matched.slice(0, depth + 1).map(componentOf);
    return computed<T>((previous) => {
        const left = pageAndParents.some((component, index) => componentOf(route.matched[index]) !== component);
        return left ? (previous as T) : (route.params[name] as T);
    });
}
