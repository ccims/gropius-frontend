<template>
    <img
        :src="failed ? initialAvatar(user.displayName) : user.avatar"
        class="rounded-circle"
        alt=""
        @error="failed = true"
    />
</template>
<script setup lang="ts">
import { type PropType, ref, watch } from "vue";
import { initialAvatar } from "@/util/initialAvatar";

/** The picture of a user. It may be on the server of an IMS, which not every browser can reach. */
const props = defineProps({
    user: {
        type: Object as PropType<{ avatar: string; displayName: string }>,
        required: true
    }
});

const failed = ref(false);
watch(
    () => props.user.avatar,
    () => (failed.value = false)
);
</script>
