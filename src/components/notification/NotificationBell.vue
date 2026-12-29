<template>
    <!-- without a user or for a backend that has no notifications there is nothing it could show -->
    <v-btn
        v-if="available && store.user != undefined"
        icon
        variant="text"
        to="/notifications"
        :active="false"
        :aria-label="count > 0 ? `Notifications, ${unreadText(count)}` : 'Notifications'"
    >
        <v-badge :model-value="count > 0" :content="unreadCountText(count)" color="warning">
            <v-icon icon="mdi-bell-outline" size="large" />
        </v-badge>
        <v-tooltip activator="parent" location="bottom">
            {{ count > 0 ? unreadText(count) : "Notifications" }}
        </v-tooltip>
    </v-btn>
</template>
<script setup lang="ts">
import { useAppStore } from "@/store/app";
import { useUnreadCount } from "@/util/notifications/inbox";
import { unreadCountText, unreadText } from "@/util/notifications/inboxTexts";

const store = useAppStore();
const { count, available } = useUnreadCount();
</script>
