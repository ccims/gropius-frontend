import type { TabSegment, TitleSegment } from "@/components/BaseLayout.vue";
import type { IconSideBarItem, SideBarItem } from "@/components/SideBar.vue";
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { areaOf, useAreas } from "./areas";
import { backStep, isMainPage, sectionQuery, type NavigationState } from "./routing/mobileNavigation";
import { usePhone } from "./usePageScroll";

/**
 * The navigation on phones: the areas are always at the lower edge, and the header shows where in the area the user is.
 * What is the left bar on larger screens is a list of sections, which open as pages of their own.
 */
export function useMobileNavigation(props: {
    titleSegments: TitleSegment[];
    tabs: TabSegment[];
    leftSidebarItems: SideBarItem[][];
}) {
    const route = useRoute();
    const router = useRouter();
    const phone = usePhone();
    const areas = useAreas();

    const active = computed(() => phone.value && route.name != "login");

    const sections = computed(() =>
        props.leftSidebarItems.map((group) => group.filter((item): item is IconSideBarItem => "to" in item))
    );
    const sectionPaths = computed(() =>
        sections.value.flat().map((item) => ({ name: item.name, path: router.resolve(item.to).path }))
    );
    const sectionList = computed(() => sectionPaths.value.at(0)?.path);
    const showsSections = computed(
        () => active.value && route.path == sectionList.value && route.query[sectionQuery] == undefined
    );
    const openSection = computed(() =>
        active.value && !showsSections.value
            ? sectionPaths.value.findLast(({ path }) => route.path == path || route.path.startsWith(`${path}/`))
            : undefined
    );

    /** Inside of a project, component, … and not only in the list of them */
    const inEntity = computed(() => "icon" in props.titleSegments[0]);

    const state = computed<NavigationState>(() => ({
        path: route.path,
        tabs: props.tabs.map((tab) => router.resolve(tab.path).path),
        title: props.titleSegments.map((segment) => router.resolve(segment.path).path),
        sectionList: openSection.value && sectionList.value
    }));

    const title = computed<TitleSegment[]>(() => {
        const area = areaOf(areas.value, route.path);
        const names = inEntity.value ? props.titleSegments.slice(1) : [];
        // the name of a project, component, … is not known while it is loading
        const segments = names.length > 0 || area == undefined ? names : [{ name: area.name, path: area.path }];
        const section = openSection.value;
        if (segments.length == 0) {
            return [{ name: "Gropius", path: "/" }];
        }
        return section == undefined ? segments : [...segments, { name: section.name, path: route.fullPath }];
    });

    const visibleTabs = computed(() => (inEntity.value && isMainPage(state.value) ? props.tabs : []));
    const hasBack = computed(() => inEntity.value || openSection.value != undefined);

    function goBack() {
        const previous: unknown = window.history.state?.back;
        const step = backStep({ ...state.value, previous: typeof previous == "string" ? previous : undefined });
        if (step == "history") {
            router.back();
        } else {
            // the page above takes the place of this one, or "back" of the browser would return to it
            router.replace(step.to);
        }
    }

    return { active, sections, showsSections, title, visibleTabs, hasBack, goBack };
}
