<template>
    <div class="sync-user-input w-100">
        <div class="text-subtitle-1 mb-1">{{ label }}</div>
        <div v-if="isSyncUser" class="text-body-2 text-medium-emphasis mb-3">
            The account the sync uses on this IMS: it reads the IMS projects and writes issues and comments as this
            user. Choose an IMS user of this IMS that is linked to a Gropius user in the login service (its owner has
            signed in with, or linked, this IMS account in Gropius). The sync gets the account's token from the login
            service, and only after the owner allowed it ("Allow sync others" in the Danger tab of this IMS). Without a
            usable account the sync reports AUTH_FAILED and does not sync.
        </div>
        <div v-else class="text-body-2 text-medium-emphasis mb-3">A user of this IMS.</div>
        <div v-if="imsId == undefined" class="text-body-2 text-medium-emphasis">
            Can be chosen after the IMS is created: its users are created when someone links their account of this IMS
            in the login service, or by the sync.
        </div>
        <template v-else>
            <FetchingAutocomplete
                :model-value="model ?? undefined"
                mode="model"
                :fetch="searchImsUsers"
                :initial-items="initialItems"
                :dependency="imsId"
                label="IMS user"
                item-title="displayName"
                placeholder="Search by name or username"
                :readonly="readonly"
                :clearable="!readonly"
                @update:model-value="setUser($event)"
                @selected-item="selectedUser = $event"
            >
                <template #item="{ props: itemProps, item }">
                    <v-list-item
                        v-bind="itemProps"
                        :title="item.raw.displayName"
                        :subtitle="userSubtitle(item.raw)"
                        lines="two"
                    >
                        <template #prepend>
                            <User :user="item.raw" :show-name="false" class="mr-2" />
                        </template>
                        <template #append>
                            <v-icon
                                v-if="item.raw.gropiusUser == undefined"
                                icon="mdi-link-variant-off"
                                color="warning"
                                size="small"
                            />
                        </template>
                    </v-list-item>
                </template>
            </FetchingAutocomplete>
            <v-alert
                v-if="current != undefined && current.gropiusUser == undefined"
                type="warning"
                variant="tonal"
                density="compact"
                class="mt-1"
            >
                {{ current.displayName }} is not linked to a Gropius user, so the login service has no token for it. The
                owner of the account has to link it in Gropius first (sign in with this IMS, or add it to their
                account).
            </v-alert>
            <div v-else-if="current?.gropiusUser" class="text-body-2 text-medium-emphasis mt-1">
                Linked to the Gropius user {{ current.gropiusUser.displayName }}
                <template v-if="current.gropiusUser.username">({{ current.gropiusUser.username }})</template>.
            </div>
            <div v-else-if="model != undefined && current === null" class="text-body-2 text-warning mt-1">
                The stored IMS user {{ model }} was not found or is not visible to you.
            </div>
        </template>
    </div>
</template>
<script lang="ts" setup>
import { graphql } from "@/gql";
import { queryNodeThrow, requestThrow } from "@/gql/client";
import type { SyncImsUserInfoFragment } from "@/gql/graphql";
import { transformSearchQuery } from "@/util/searchQueryTransformer";
import { SYNC_USER_FIELD } from "@/util/sync/syncUser";
import { withErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, ref, type PropType } from "vue";
import User from "../info/User.vue";
import FetchingAutocomplete from "./FetchingAutocomplete.vue";

const searchImsUsersQuery = graphql(`
    query searchIMSUsersForSyncUser($query: String!, $count: Int!, $ims: ID!) {
        searchUsers(query: $query, first: $count, filter: { isIMSUserAnd: { ims: { id: { eq: $ims } } } }) {
            ... on IMSUser {
                ...SyncImsUserInfo
            }
        }
    }
`);

const listImsUsersQuery = graphql(`
    query listIMSUsersForSyncUser($ims: ID!, $count: Int!) {
        node(id: $ims) {
            id
            ... on IMS {
                users(first: $count) {
                    nodes {
                        ...SyncImsUserInfo
                    }
                }
            }
        }
    }
`);

const getImsUserQuery = graphql(`
    query getIMSUserForSyncUser($id: ID!) {
        node(id: $id) {
            id
            ... on IMSUser {
                ...SyncImsUserInfo
            }
        }
    }
`);

const props = defineProps({
    /** The IMS whose users can be chosen; undefined while the IMS is created */
    imsId: {
        type: String,
        required: false
    },
    /** Name of the templated field */
    name: {
        type: String,
        default: SYNC_USER_FIELD
    },
    label: {
        type: String,
        default: "Sync user"
    },
    readonly: {
        type: Boolean,
        default: false
    }
});

const model = defineModel({
    type: String as PropType<string | null>,
    required: false
});

const isSyncUser = computed(() => props.name == SYNC_USER_FIELD);

const selectedUser = ref<SyncImsUserInfoFragment | undefined>(undefined);

function setUser(value: string | string[] | undefined) {
    // cleared: null, so the field is stored as "no sync user"
    model.value = typeof value === "string" && value.length > 0 ? value : null;
}

/** The stored user (loaded by id), null if not found / not readable, undefined while loading or if none */
const storedUser = computedAsync(async () => {
    const id = model.value;
    if (id == undefined || id == "") {
        return undefined;
    }
    try {
        const node = await queryNodeThrow(getImsUserQuery, "IMSUser", { id });
        return node as SyncImsUserInfoFragment;
    } catch {
        return null;
    }
}, undefined);

const current = computed(() => {
    if (selectedUser.value != undefined && selectedUser.value.id == model.value) {
        return selectedUser.value;
    }
    return storedUser.value;
});

const initialItems = computed(() => (storedUser.value ? [storedUser.value] : []));

function userSubtitle(user: SyncImsUserInfoFragment): string {
    const parts = [user.username ?? ""];
    parts.push(
        user.gropiusUser != undefined
            ? `linked to ${user.gropiusUser.displayName}`
            : "not linked to a Gropius user (no token)"
    );
    return parts.filter((part) => part.length > 0).join(" · ");
}

async function searchImsUsers(filter: string, count: number): Promise<SyncImsUserInfoFragment[]> {
    const ims = props.imsId;
    if (ims == undefined) {
        return [];
    }
    return await withErrorMessage(async () => {
        const query = transformSearchQuery(filter);
        if (query != undefined) {
            const res = await requestThrow(searchImsUsersQuery, { query, count, ims });
            return res.searchUsers.filter((user): user is SyncImsUserInfoFragment => user.__typename == "IMSUser");
        }
        const res = await requestThrow(listImsUsersQuery, { ims, count });
        const node = res.node;
        return node != undefined && "users" in node ? node.users.nodes : [];
    }, "Error searching the users of the IMS");
}
</script>
<style scoped>
.sync-user-input {
    max-width: 700px;
}
</style>
