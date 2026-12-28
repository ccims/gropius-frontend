<template>
    <v-btn
        v-if="directAction != undefined && !floatingAction && !onlyMenu"
        icon
        variant="text"
        :aria-label="itemName(directAction)"
        @click="directAction.onClick()"
    >
        <v-icon :icon="directAction.icon" />
        <v-tooltip activator="parent" location="bottom">{{ itemName(directAction) }}</v-tooltip>
    </v-btn>
    <v-btn v-if="hasMenu" icon="mdi-dots-vertical" variant="text" aria-label="Actions" id="mobile-actions" />
    <v-menu v-if="hasMenu" activator="#mobile-actions" location="bottom end">
        <slot>
            <v-list rounded="lger" class="pa-2" bg-color="surface-elevated-3">
                <template v-for="(group, groupIndex) in items" :key="groupIndex">
                    <v-divider v-if="groupIndex > 0" class="my-1" />
                    <v-list-item
                        v-for="(item, index) in group"
                        :key="index"
                        :title="itemName(item)"
                        :prepend-icon="item.icon"
                        :disabled="item.disabled"
                        :to="'to' in item ? item.to : undefined"
                        @click="'onClick' in item && item.onClick()"
                    />
                </template>
            </v-list>
        </slot>
    </v-menu>
</template>
<script setup lang="ts">
import { computed, type PropType, useSlots } from "vue";
import { directActionOf, itemName, type SideBarItem } from "../SideBar.vue";

/**
 * The items of the right bar on small screens: the first action that is allowed is a button, all of them are in a menu
 * that shows their names.
 */
const props = defineProps({
    items: {
        type: Array as PropType<SideBarItem[][]>,
        required: true
    },
    /** The first action is somewhere else */
    floatingAction: {
        type: Boolean,
        default: false
    },
    /** There is no room for the first action, so it is only in the menu */
    onlyMenu: {
        type: Boolean,
        default: false
    }
});

const slots = useSlots();
const allItems = computed(() => props.items.flat());
const directAction = computed(() => directActionOf(props.items));
const hasMenu = computed(
    () =>
        slots.default != undefined ||
        allItems.value.length > (directAction.value != undefined && !props.onlyMenu ? 1 : 0)
);
</script>
