<template>
    <v-btn icon variant="text" class="account-button" aria-label="Account and settings">
        <img v-if="store.user != undefined" :src="store.user.avatar" class="avatar rounded-circle" alt="" />
        <v-icon v-else icon="mdi-cog" />
        <v-menu activator="parent" location="bottom end" :close-on-content-click="false">
            <v-card rounded="lger" color="surface-elevated-3" elevation="4" class="account-menu">
                <AccountCard v-if="store.user != undefined" :user="store.user" class="mt-0" elevation="0" />
                <v-list class="account-list">
                    <v-list-item
                        title="Toggle light/dark mode"
                        :prepend-icon="lightMode ? 'mdi-weather-sunny' : 'mdi-weather-night'"
                        @click="lightMode = !lightMode"
                    />
                    <v-divider v-if="(store.legalInformation?.length ?? 0) > 0" class="my-1" />
                    <v-list-item
                        v-for="info in store.legalInformation"
                        :key="info.id"
                        :title="info.label"
                        :to="{ name: 'legal-information', params: { legalInformation: info.id } }"
                    />
                </v-list>
            </v-card>
        </v-menu>
    </v-btn>
</template>
<script setup lang="ts">
import { useAppStore } from "@/store/app";
import AccountCard from "../AccountCard.vue";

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

.account-list {
    background: transparent;
}

.account-menu :deep(.account-card) {
    width: 100%;

    p {
        max-width: 100%;
        margin-block: 4px;
        white-space: normal;
        overflow-wrap: anywhere;
        text-align: center;
    }
}
</style>
