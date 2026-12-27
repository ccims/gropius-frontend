<template>
    <div ref="reactContainer" class="graphiql-container" />
</template>
<script setup lang="ts">
import React from "react";
import { createRoot } from "react-dom/client";
import { onMounted, ref } from "vue";
import { GraphiQL, type GraphiQLProps } from "graphiql";
import { explorerPlugin } from "@graphiql/plugin-explorer";
import { createGraphiQLFetcher } from "@graphiql/toolkit";
import "graphiql/style.css";
import "@graphiql/plugin-explorer/style.css";
import { useAppStore } from "@/store/app";

const reactContainer = ref();
const store = useAppStore();

/**
 * Fetcher for GraphiQL that includes the Authorization header.
 */
const gqlFetcher = createGraphiQLFetcher({
    url: "/api/graphql",
    fetch: async (input, init) => {
        const headers = init?.headers ? new Headers(init.headers) : new Headers();
        headers.set("Authorization", `Bearer ${await store.getAccessToken()}`);
        return fetch(input, { ...init, headers });
    }
});

/**
 * A GraphiQL component with the Explorer plugin.
 */
function GraphiQLWithExplorer() {
    // @ts-ignore-next-line taken from official example, however types seem to be incorrect
    const plugin = explorerPlugin();
    const props: GraphiQLProps = {
        fetcher: gqlFetcher,
        isHeadersEditorEnabled: false,
        shouldPersistHeaders: true,
        plugins: [plugin]
    };
    // @ts-ignore-next-line taken from official example, however some types seem to conflict
    return React.createElement(GraphiQL, props);
}

onMounted(() => {
    const root = createRoot(reactContainer.value);
    root.render(React.createElement(GraphiQLWithExplorer));
});
</script>
<style scoped>
.graphiql-container {
    padding: 4px;
}
</style>
<style lang="scss">
@use "sass:map";
@use "vuetify/settings";
@use "@/styles/breakpoints";

.graphiql-container * {
    outline: none !important;
}

@media #{breakpoints.$mobile}, (pointer: coarse) {
    .graphiql-container {
        .graphiql-tab-button,
        .graphiql-tab-add,
        .graphiql-tab-close,
        .graphiql-editor-tools > button,
        .graphiql-toolbar > button {
            min-width: 44px;
            min-height: 44px;
        }

        // the editor has 15px, smaller fonts than 16px make iOS zoom in
        .monaco-editor .inputarea {
            font-size: 16px !important;
        }
    }
}

/* the parts of GraphiQL are next to each other, which leaves no room for the text of the query: put them on top of each other */
@media #{map.get(settings.$display-breakpoints, "xs")} {
    .graphiql-container {
        &:has(> .graphiql-sidebar),
        .graphiql-main,
        #graphiql-session {
            flex-direction: column;
        }

        .graphiql-sidebar {
            flex-direction: row;
            width: 100%;

            > button {
                margin-top: 0 !important;
            }
        }

        .graphiql-main {
            min-height: 0;
        }

        .graphiql-sessions {
            margin: 0;
        }

        .graphiql-horizontal-drag-bar {
            display: none;
        }
    }
}
</style>
