<template>
    <BaseLayout
        :title-segments="titleSegments"
        :tabs="tabs"
        :left-sidebar-items="leftSidebarItems"
        :right-sidebar-items="rightSidebarItems"
    >
        <template #content>
            <router-view />
        </template>
    </BaseLayout>
</template>
<script setup lang="ts">
import { computed, inject } from "vue";
import { useRoute } from "vue-router";
import BaseLayout from "@/components/BaseLayout.vue";
import type { SideBarItem } from "@/components/SideBar.vue";
import { eventBusKey } from "@/util/keys";
import { useUnreadCount } from "@/util/notifications/inbox";
import { unreadCountText } from "@/util/notifications/inboxTexts";
import { type InboxView, parseView } from "@/util/notifications/inboxView";
import { usePhone } from "@/util/usePageScroll";

const route = useRoute();
const phone = usePhone();
const eventBus = inject(eventBusKey);
const { count } = useUnreadCount();

const titleSegments = [
    { icon: "mdi-bell-outline", path: "/notifications" },
    { name: "Notifications", path: "/notifications" }
];

const tabs = [
    { name: "Inbox", path: "/notifications" },
    { name: "Settings", path: "/notifications/settings" }
];

const isInbox = computed(() => route.name == "notifications");
const view = computed(() => parseView(route.query.view));

function viewItem(name: string, icon: string, itemView: InboxView, badge?: string) {
    return {
        name,
        icon,
        color: "secondary",
        to: { name: "notifications", query: itemView == "inbox" ? {} : { view: itemView } },
        active: view.value == itemView,
        badge
    };
}

/** On phones the sections would be a page before the inbox, there they are filters of the list */
const leftSidebarItems = computed<SideBarItem[][]>(() =>
    isInbox.value && !phone.value
        ? [
              [
                  viewItem("Inbox", "mdi-inbox-outline", "inbox"),
                  viewItem(
                      "Unread",
                      "mdi-email-outline",
                      "unread",
                      count.value > 0 ? unreadCountText(count.value) : undefined
                  ),
                  viewItem("Done", "mdi-check", "done")
              ]
          ]
        : []
);

const nothingToRead = computed(() => count.value == 0 || view.value == "done");

/** On phones an action that is not possible would be a menu with nothing to choose */
const rightSidebarItems = computed<SideBarItem[][]>(() =>
    isInbox.value && !(phone.value && nothingToRead.value)
        ? [
              [
                  {
                      icon: "mdi-email-open-multiple-outline",
                      description: "Mark all as read",
                      color: "secondary",
                      disabled: nothingToRead.value,
                      onClick: () => eventBus?.emit("mark-all-notifications-read", undefined)
                  }
              ]
          ]
        : []
);
</script>
