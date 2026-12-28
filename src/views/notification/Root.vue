<template>
    <BaseLayout :title-segments="titleSegments" :tabs="tabs">
        <template #content>
            <router-view />
        </template>
    </BaseLayout>
</template>
<script setup lang="ts">
import BaseLayout from "@/components/BaseLayout.vue";

const titleSegments = [
    { icon: "mdi-bell-outline", path: "/notifications" },
    { name: "Notifications", path: "/notifications" }
];

const tabs = [
    { name: "Inbox", path: "/notifications" },
    { name: "Settings", path: "/notifications/settings" }
];
</script>
