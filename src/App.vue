<template>
    <router-view />
</template>

<script lang="ts" setup>
import mitt from "mitt";
import type { Events } from "./util/eventBus";
import { provide, watchEffect } from "vue";
import { eventBusKey } from "./util/keys";
import { usePageScroll } from "./util/usePageScroll";

const eventBus = mitt<Events>();
provide(eventBusKey, eventBus);

const pageScroll = usePageScroll();
watchEffect(() => document.documentElement.classList.toggle("page-scroll", pageScroll.value));
</script>
<style>
body,
html,
#app {
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    overflow: hidden !important;
}

/* the part of the screen that the address bar of a mobile browser and the on-screen keyboard leave, see visualViewport.ts */
#app {
    position: relative;
    top: var(--visual-viewport-top, 0px);
    height: var(--visual-viewport-height, 100dvh);
}

/* On phones the document scrolls, see usePageScroll.ts */
html.page-scroll {
    height: auto;
    overflow: hidden auto !important;
    /* what is scrolled to must not end up below the header or the navigation at the bottom */
    scroll-padding: calc(var(--page-header-height, 0px) + 8px) 0 80px;
}

.page-scroll body {
    height: auto;
    overflow: visible !important;
}

.page-scroll #app {
    top: 0;
    height: auto;
    min-height: 100dvh;
    overflow: visible !important;
}

::-webkit-scrollbar {
    width: 9px !important;
    height: 9px !important;
}

::-webkit-scrollbar-track {
    background: transparent !important;
}

::-webkit-scrollbar-thumb {
    border: 3px solid transparent !important;
    border-radius: 10px !important;
    background: rgba(var(--v-theme-on-surface), 0.25) !important;
    background-clip: padding-box !important;
}

::-webkit-scrollbar-thumb:hover {
    border: 0 !important;
}

::-webkit-scrollbar-corner {
    visibility: hidden !important;
}

/* The graph editor measures its elements here, below the page. Without this, the page could be scrolled out of the screen */
.sprotty-hidden {
    position: absolute;
    top: 0;
    left: 0;
    width: 0;
    height: 0;
    overflow: hidden;
}

.v-tooltip.rich-tooltip > .v-overlay__content {
    background: rgb(var(--v-theme-surface-container));
    color: rgb(var(--v-theme-on-surface-container));
    padding: 12px;
    border-radius: 12px;
    box-shadow:
        0 3px 3px -2px var(--v-shadow-key-umbra-opacity, rgba(0, 0, 0, 0.2)),
        0 3px 4px 0 var(--v-shadow-key-penumbra-opacity, rgba(0, 0, 0, 0.14)),
        0 1px 8px 0 var(--v-shadow-key-penumbra-opacity, rgba(0, 0, 0, 0.12)) !important;
}

.border-medium-emphasis {
    --v-border-opacity: var(--v-medium-emphasis-opacity) !important;
}

.flex-1-1-0 {
    flex: 1 1 0 !important;
}

.text-ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.pointer-events-all {
    pointer-events: all;
}

.v-btn-group.segmented-button {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    flex-shrink: 0;
}

.v-switch .v-selection-control:not(.v-selection-control--dirty) .v-switch__track {
    border: solid 2px rgb(var(--v-theme-outline));
}

.v-switch .v-selection-control:not(.v-selection-control--dirty) .v-switch__thumb {
    background-color: rgb(var(--v-theme-outline));
}

.v-switch .v-selection-control.v-selection-control--dirty .v-switch__thumb {
    background-color: rgb(var(--v-theme-on-primary));
}

.v-stepper .v-window {
    overflow-y: auto;
    margin: 10px;
    padding: 10px;
}

.v-stepper .v-stepper-header {
    border-bottom: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
    flex-shrink: 0;
}

.v-field .v-field__outline {
    color: rgb(var(--v-theme-outline));
}
.v-field.v-field--error:hover:not(.v-field--focused) .v-field__outline {
    color: rgb(var(--v-theme-on-error-container));
}

.v-field:not(.v-field--focused) .v-label.v-field-label {
    color: rgb(var(--v-theme-on-surface-variant));
}
.v-field.v-field--error:hover:not(.v-field--focused) .v-label.v-field-label {
    color: rgb(var(--v-theme-on-error-container));
}

.v-field:hover .v-field__outline {
    color: rgb(var(--v-theme-on-surface));
}

.v-label {
    opacity: 1 !important;
}
</style>
