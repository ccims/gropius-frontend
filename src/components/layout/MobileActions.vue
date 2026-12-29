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
                <template v-if="watchSetting != undefined">
                    <v-divider v-if="allItems.length > 0" class="my-1" />
                    <v-list-item
                        title="Watch"
                        :subtitle="levelText(watchSetting)"
                        :prepend-icon="notificationLevelInfos[watchSetting.level].icon"
                        :aria-label="settingDescription(watchSetting)"
                        @click="showWatchMenu = true"
                    />
                </template>
            </v-list>
        </slot>
    </v-menu>
    <WatchMenu
        v-if="watchSetting != undefined"
        v-model="showWatchMenu"
        :setting="watchSetting"
        activator="#mobile-actions"
    />
</template>
<script setup lang="ts">
import { computed, type PropType, ref, useSlots } from "vue";
import { levelText, notificationLevelInfos, settingDescription } from "@/util/notifications/notificationSettings";
import { useNotificationSetting } from "@/util/useNotificationSetting";
import WatchMenu from "../notification/WatchMenu.vue";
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
    },
    /** The id of the node whose notifications can be chosen in the menu */
    watchTarget: {
        type: String,
        required: false
    }
});

const { setting: watchSetting } = useNotificationSetting(() => props.watchTarget);
const showWatchMenu = ref(false);

const slots = useSlots();
const allItems = computed(() => props.items.flat());
const directAction = computed(() => directActionOf(props.items));
const hasMenu = computed(
    () =>
        slots.default != undefined ||
        watchSetting.value != undefined ||
        allItems.value.length > (directAction.value != undefined && !props.onlyMenu ? 1 : 0)
);
</script>
