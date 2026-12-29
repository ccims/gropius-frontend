import { useAppStore } from "@/store/app";
import { computed, type ComputedRef } from "vue";

export interface Area {
    name: string;
    path: string;
    icon: string;
}

/** The areas of Gropius the current user can open */
export function useAreas(): ComputedRef<Area[]> {
    const store = useAppStore();
    return computed(() => {
        const areas = [
            { name: "Home", path: "/", icon: "mdi-home" },
            { name: "Components", path: "/components", icon: "$component" },
            { name: "Projects", path: "/projects", icon: "$project" }
        ];
        if (store.canAccessIMSs) {
            areas.push({ name: "IMSs", path: "/imss", icon: "$ims" });
        }
        areas.push({ name: "Templates", path: "/templates", icon: "mdi-file-document-outline" });
        const user = store.user;
        if (user?.__typename == "GropiusUser" && user.isAdmin) {
            areas.push({ name: "Admin", path: "/admin", icon: "mdi-shield-crown-outline" });
        }
        return areas;
    });
}

/** The area a page belongs to */
export function areaOf(areas: Area[], path: string): Area | undefined {
    return areas.find((area) => path == area.path || (area.path != "/" && path.startsWith(`${area.path}/`)));
}
