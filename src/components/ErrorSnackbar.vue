<template>
    <v-snackbar v-model="showSnackbar" :timeout="timeout" color="inverse-surface" @after-leave="showError">
        {{ currentError }}
    </v-snackbar>
</template>
<script setup lang="ts">
import { useAppStore } from "@/store/app";
import { storeToRefs } from "pinia";
import { nextTick } from "vue";
import { computed, ref, watch } from "vue";

const store = useAppStore();
const { errors } = storeToRefs(store);

const showSnackbar = ref(false);
const currentError = ref<string>("");
/** Long messages (e.g. with the reason of a refusal) stay longer, so that they can be read */
const timeout = computed(() => Math.min(15000, Math.max(2500, currentError.value.length * 70)));

watch(
    () => errors.value,
    async () => {
        if (!showSnackbar.value) {
            await nextTick();
            showError();
        }
    }
);

function showError() {
    const error = store.popError();
    if (error != undefined) {
        currentError.value = error;
        showSnackbar.value = true;
    }
}
</script>
