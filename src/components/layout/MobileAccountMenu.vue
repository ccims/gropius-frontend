<template>
    <v-btn icon variant="text" class="account-button" aria-label="Account and settings">
        <UserAvatar v-if="store.user != undefined" :user="store.user" class="avatar" />
        <v-icon v-else icon="mdi-cog" />
        <v-menu activator="parent" location="bottom end" :close-on-content-click="false">
            <v-card rounded="lger" color="surface-elevated-3" elevation="4" class="account-menu">
                <AccountSettings v-model:light-mode="lightMode" />
            </v-card>
        </v-menu>
    </v-btn>
</template>
<script setup lang="ts">
import { useAppStore } from "@/store/app";
import AccountSettings from "./AccountSettings.vue";
import UserAvatar from "../info/UserAvatar.vue";

const store = useAppStore();

const lightMode = defineModel<boolean>("lightMode", { required: true });
</script>
<style scoped lang="scss">
.avatar {
    width: 40px;
    height: 40px;
}

.account-menu {
    width: 300px;
    max-width: 100%;
}
</style>
