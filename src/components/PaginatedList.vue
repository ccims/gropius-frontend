<template>
    <div class="d-flex h-100 flex-column paginated-list" :class="{ 'paginated-list--page': stickyBar }" ref="root">
        <DefineSortButton>
            <v-btn icon :variant="compact ? 'text' : 'outlined'">
                <v-icon :icon="sortIcon" />
                <v-tooltip activator="parent" location="bottom"> Sort </v-tooltip>
                <v-menu activator="parent" location="bottom end">
                    <v-list rounded="lger" class="pa-2" bg-color="surface-elevated-3">
                        <template v-if="multipleSortFields">
                            <v-list-item
                                v-for="field in Object.keys(sortFields as Record<string, unknown>)"
                                :key="field"
                                :title="field"
                                :prepend-icon="field == currentSortField ? 'mdi-check' : 'mdi-blank'"
                                @click="currentSortField = field as K"
                            />
                            <v-divider class="my-1" />
                        </template>
                        <v-list-item
                            v-for="ascending in [true, false]"
                            :key="ascending.toString()"
                            :title="ascending ? 'Ascending' : 'Descending'"
                            :prepend-icon="ascending == sortAscending ? 'mdi-check' : 'mdi-blank'"
                            @click="sortAscending = ascending"
                        />
                    </v-list>
                </v-menu>
            </v-btn>
        </DefineSortButton>
        <div class="list-bar" :class="{ 'list-bar--sticky': stickyBar }">
            <div v-if="!compact || searching" class="d-flex align-center mt-3 mb-2 ml-3 top-bar">
                <v-text-field
                    v-model="searchString"
                    label="Search"
                    class="search-field"
                    :class="{ 'mr-3': !sortable && !compact }"
                    prepend-inner-icon="mdi-magnify"
                    clearable
                    :autofocus="searchOpened"
                />
                <v-btn v-if="compact" icon="mdi-close" variant="text" aria-label="Close search" @click="closeSearch" />
                <template v-else>
                    <slot v-if="!phone" name="search-append" :compact="false" />
                    <SortButton v-if="phone && sortable" v-show="transformedSearchQuery == undefined" class="mx-2" />
                    <div
                        v-else-if="sortable"
                        class="sort-container d-flex mr-3"
                        :class="{
                            hidden: transformedSearchQuery != undefined,
                            'sort-container-small': !multipleSortFields
                        }"
                    >
                        <v-select
                            v-if="multipleSortFields"
                            v-model="currentSortField"
                            label="Sort by"
                            class="ml-2"
                            :class="{ hidden: transformedSearchQuery != undefined }"
                            variant="outlined"
                            :items="Object.keys(sortFields as Record<string, unknown>)"
                        ></v-select>
                        <v-btn icon variant="outlined" @click="toggleSortDirection()" class="ml-2">
                            <v-icon :icon="sortIcon" />
                            <v-tooltip activator="parent" location="bottom"> Toggle sort sort </v-tooltip>
                        </v-btn>
                    </div>
                </template>
            </div>
            <div v-show="!compact || !searching" :class="{ 'd-flex align-center compact-bar': compact }">
                <!-- the additional filter keeps its place in the template, otherwise it would lose its state on rotation -->
                <div class="mx-3 mb-1" :class="{ 'filter-strip mobile-strip': mobile }">
                    <!-- takes back the space the content of the slot keeps to the search field -->
                    <div v-if="phone && $slots['search-append']" class="ml-n2">
                        <slot name="search-append" :compact="compact" />
                    </div>
                    <slot name="additional-filter" />
                </div>
                <template v-if="compact">
                    <SortButton v-if="sortable" />
                    <v-btn
                        icon="mdi-magnify"
                        variant="text"
                        aria-label="Search"
                        class="mr-1"
                        @click="searchOpened = true"
                    />
                </template>
            </div>
        </div>
        <div class="overflow-y-auto flex-1-1 px-3 list-container">
            <div v-if="loadingFailed" class="d-flex flex-wrap align-center ga-3 text-medium-emphasis" role="alert">
                The {{ name }} could not be loaded.
                <DefaultButton variant="outlined" @click="updateItems(false)">Try again</DefaultButton>
            </div>
            <slot v-else-if="currentItems.length == 0 && loadedInitially" name="empty">
                <div class="text-medium-emphasis">No {{ name }} found</div>
            </slot>
            <CustomList :items="currentItems" :to="to" @open="emit('open', $event)">
                <template #item="{ item }">
                    <slot name="item" :item="item" />
                </template>
            </CustomList>
            <div
                v-if="pageCount > 1 && (plainSearch || transformedSearchQuery == undefined)"
                class="d-flex justify-center pagination-container"
            >
                <v-pagination v-model="currentPage" :length="pageCount" class="pagination flex-1-1"></v-pagination>
            </div>
        </div>
        <slot />
    </div>
</template>
<script setup lang="ts" generic="T, S extends string, K extends string">
import { useSlots, useTemplateRef, watch } from "vue";
import { type Ref, onMounted } from "vue";
import { type PropType, ref } from "vue";
import { type RouteLocationRaw, useRoute, useRouter } from "vue-router";
import CustomList from "./CustomList.vue";
import { computed } from "vue";
import { transformSearchQuery } from "@/util/searchQueryTransformer";
import type { WritableComputedRef } from "vue";
import { ItemManager } from "@/util/itemManager";
import { useDisplay } from "vuetify";
import { createReusableTemplate } from "@vueuse/core";
import { usePageScroll, usePhone } from "@/util/usePageScroll";

const props = defineProps({
    /** Without any, the order is fixed */
    sortFields: {
        type: Object as PropType<Record<K, S | "ID" | (S | "ID")[]>>,
        required: true
    },
    sortAscendingInitially: {
        type: Boolean,
        default: true
    },
    itemManager: {
        type: Object as PropType<ItemManager<T, S | "ID">>,
        required: true
    },
    itemCount: {
        type: Number,
        required: false,
        default: 25
    },
    to: {
        type: Function as PropType<(item: T) => RouteLocationRaw | undefined>,
        required: true
    },
    dependencies: {
        type: Array as PropType<any[]>,
        required: false,
        default: () => []
    },
    name: {
        type: String,
        required: true
    },
    queryParamPrefix: {
        type: String,
        required: false
    },
    /** The item manager gets the text as it was typed, and its results have pages like the whole list */
    plainSearch: {
        type: Boolean,
        default: false
    }
});

const emit = defineEmits<{ open: [item: T] }>();

const route = useRoute();
const router = useRouter();

const queryMode = computed(() => props.queryParamPrefix != undefined);
const sortable = computed(() => Object.keys(props.sortFields as Record<K, unknown>).length > 0);
const multipleSortFields = computed(() => Object.keys(props.sortFields as Record<K, unknown>).length > 1);

const searchString = useQueryParam(
    "search",
    "",
    (value) => value,
    (value) => value
);
const transformedSearchQuery = computed(() =>
    props.plainSearch ? searchString.value.trim() || undefined : transformSearchQuery(searchString.value)
);
const currentSortField = useQueryParam<K>(
    "sort",
    Object.keys(props.sortFields as Record<K, unknown>)[0] as K,
    (value) => value as K,
    (value) => value
);
const sortAscending = useQueryParam(
    "asc",
    props.sortAscendingInitially,
    (value) => value == "true",
    (value) => value.toString()
);
const loadedInitially = ref(false);
const loadingFailed = ref(false);

const pageCount = ref(0);
const currentPage = useQueryParam(
    "page",
    1,
    (value) => parseInt(value),
    (value) => value.toString()
);
const currentItems = ref<T[]>([]) as Ref<T[]>;

const sortIcon = computed(() => (sortAscending.value ? "mdi-sort-ascending" : "mdi-sort-descending"));

const { mobile } = useDisplay();
const phone = usePhone();
const pageScroll = usePageScroll();
const slots = useSlots();
const [DefineSortButton, SortButton] = createReusableTemplate();

/** The list of a page keeps its state in the address, others are in a dialog or next to the graph */
const stickyBar = computed(() => pageScroll.value && queryMode.value);
/** Phones have room for one row: the filters, or the search field that is opened by a button */
const compact = computed(
    () => stickyBar.value && (slots["search-append"] != undefined || slots["additional-filter"] != undefined)
);
const searchOpened = ref(false);
const searching = computed(() => searchOpened.value || !!searchString.value);

function closeSearch() {
    searchOpened.value = false;
    searchString.value = "";
}

const root = useTemplateRef("root");

function toggleSortDirection() {
    sortAscending.value = !sortAscending.value;
}

onMounted(async () => {
    await updateItems(false);
});

watch([transformedSearchQuery, currentSortField, sortAscending], async () => {
    await updateItems(true);
});

watch(currentPage, async () => {
    await updateItems(false);
    if (mobile.value) {
        // the buttons are below a list of many screens, so the next page would start at its end
        if (stickyBar.value) {
            window.scrollTo(0, 0);
        }
        root.value?.scrollTo(0, 0);
        root.value?.querySelector(".list-container")?.scrollTo(0, 0);
    }
});

watch(
    () => props.dependencies,
    async () => {
        await updateItems(false);
    },
    { deep: true }
);

/** The answers may arrive in another order than they were asked for */
let lastUpdate = 0;

async function updateItems(resetPage: boolean) {
    const update = ++lastUpdate;
    if (resetPage) {
        currentPage.value = 1;
    }
    const sortField: S | S[] | "ID" = (props.sortFields as Record<K, S | S[]>)[currentSortField.value];
    const sortFields = Array.isArray(sortField) ? sortField : sortable.value ? [sortField] : [];
    const sortFieldsWithId = sortFields.includes("ID") ? sortFields : ([...sortFields, "ID"] as const);

    try {
        const [items, count] = await props.itemManager.fetchItemsCaching(
            transformedSearchQuery.value,
            sortFieldsWithId.map((field) => ({
                field,
                direction: sortAscending.value ? "ASC" : "DESC"
            })),
            props.itemCount,
            currentPage.value - 1
        );
        if (update != lastUpdate) {
            return;
        }
        loadedInitially.value = true;
        loadingFailed.value = false;
        currentItems.value = items;
        pageCount.value = Math.ceil(count / props.itemCount);
        if (items.length == 0 && count > 0 && currentPage.value > pageCount.value) {
            // the last item of the last page was removed
            currentPage.value = pageCount.value;
        }
    } catch (error) {
        if (update != lastUpdate) {
            return;
        }
        // the items of the previous filter or page would look like the result
        loadingFailed.value = true;
        currentItems.value = [];
        pageCount.value = 0;
        console.error(error);
    }
}

function useQueryParam<T>(
    key: string,
    initialValue: T,
    parse: (value: string) => T,
    stringify: (value: T) => string
): WritableComputedRef<T> {
    const _value = ref<T>(initialValue) as Ref<T>;
    return computed<T>({
        get: () => {
            if (queryMode.value) {
                const value = route.query[props.queryParamPrefix + key];
                if (value) {
                    return parse(value as string);
                } else {
                    return initialValue;
                }
            }
            return _value.value;
        },
        set: (value: T) => {
            if (queryMode.value != undefined) {
                updateQuery(key, value === "" ? undefined : stringify(value));
            } else {
                _value.value = value;
            }
        }
    });
}

function updateQuery(key: string, value: string | undefined) {
    router.replace({
        query: {
            ...route.query,
            [props.queryParamPrefix + key]: value
        }
    });
}
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

// moves out of the way together with the header, see BaseLayout
.list-bar--sticky {
    position: sticky;
    top: var(--page-top);
    z-index: 3;
    background: rgb(var(--v-theme-surface));
    border-radius: 16px 16px 0 0;
    transform: var(--page-bar-transform);
    transition: transform 0.2s ease-out;
}

.compact-bar {
    padding-block: 4px;

    > .filter-strip {
        flex: 1 1 0 !important;
        min-width: 0;
        margin-bottom: 0 !important;
    }

    > .v-btn {
        flex: 0 0 auto;
    }
}

@media (prefers-reduced-motion: reduce) {
    .list-bar--sticky {
        transition: none;
    }
}

.sort-container {
    flex: 0 1 300px;
    overflow-x: clip;
    min-width: 0;
    transition: flex-basis 0.6s ease-in-out;
}

.sort-container.hidden.sort-container-small,
.sort-container.hidden {
    flex-basis: 0px;
}

.search-field {
    flex: 1 1 250px;
}

.top-bar :deep(.v-input__details) {
    display: none !important;
}

.pagination {
    max-width: 600px;
}

.pagination-container {
    flex: 1 1 300px;
}

.sort-container.sort-container-small {
    flex-basis: 56px;
}

@media #{breakpoints.$mobile} {
    .filter-strip {
        flex: 0 0 auto;
        gap: 8px;
        margin-inline: 0 !important;
        // room for the touch targets of the chips
        padding-block: 6px;

        &:empty {
            display: none;
        }
    }

    .list-container {
        padding-bottom: 12px;

        // makes room for more pages between the first and the last one
        :deep(.v-pagination__list > *) {
            margin-inline: 1px;
        }
    }
}

// on phones in landscape there is hardly room for the list, so the search scrolls away together with it
@media (max-height: 479.98px) and #{breakpoints.$mobile} {
    .paginated-list:not(.paginated-list--page) {
        overflow-y: auto;
    }

    .list-container {
        flex: none !important;
        overflow: visible !important;
    }
}
</style>
