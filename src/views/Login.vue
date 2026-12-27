<template>
    <BaseLayout>
        <template #content>
            <div class="h-100 overflow-y-auto d-flex flex-column align-center justify-center ga-4 pa-4 text-center">
                <h1 class="text-h5">Login</h1>
                <div role="alert">{{ store.loginError }}.</div>
                <DefaultButton min-height="44px" @click="startLogin(store.redirectTo || '/')"
                    >Log in again</DefaultButton
                >
            </div>
        </template>
    </BaseLayout>
</template>
<script setup lang="ts">
import BaseLayout from "@/components/BaseLayout.vue";
import { useAppStore } from "@/store/app";
import { startLogin } from "@/util/oauth";

const store = useAppStore();
</script>
