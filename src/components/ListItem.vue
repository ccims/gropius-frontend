<template>
    <div class="d-flex align-center my-2 list-item">
        <slot name="prepend" />
        <div class="flex-1-1 min-width-0 main">
            <div class="mb-1 d-flex align-center title-row">
                <slot name="title">
                    <slot name="title-prepend" />
                    <v-list-item-title>{{ title }}</v-list-item-title>
                    <slot name="title-append" />
                </slot>
            </div>
            <slot name="subtitle">
                <div
                    class="text-medium-emphasis text-body-2 text-ellipsis subtitle"
                    :class="{
                        'font-italic': italicSubtitle
                    }"
                >
                    {{ subtitle }}
                </div>
            </slot>
            <slot name="append-line" />
        </div>
        <div class="append">
            <slot name="append" />
        </div>
    </div>
</template>
<script lang="ts" setup>
defineProps({
    title: {
        type: String,
        required: false,
        default: ""
    },
    subtitle: {
        type: String,
        required: false,
        default: ""
    },
    italicSubtitle: {
        type: Boolean,
        required: false,
        default: false
    }
});
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

.min-width-0 {
    min-width: 0;
}

.append {
    display: contents;
}

// Everything is readable without a tooltip, and what follows the text moves below it if there is not enough room for both
@media #{breakpoints.$mobile} {
    .list-item {
        flex-wrap: wrap;
    }

    .main {
        flex: 1 1 0 !important;
        min-width: min(200px, 60%);
    }

    .title-row {
        flex-wrap: wrap;
        gap: 4px 8px;
    }

    .subtitle {
        white-space: normal;
        overflow-wrap: anywhere;
    }

    .append {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        margin-inline-start: auto;

        &:empty {
            display: none;
        }
    }
}
</style>
