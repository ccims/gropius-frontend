<template>
    <v-dialog v-model="managePermissionUsersDialog" width="auto" height="auto">
        <v-card
            color="surface-elevated-3"
            rounded="lger"
            class="pa-3 pb-5 manage-permission-users-dialog"
            elevation="0"
        >
            <div class="d-flex align-center">
                <v-card-title class="pl-4">Manage users</v-card-title>
                <v-spacer />
                <IconButton @click="managePermissionUsersDialog = false">
                    <v-icon icon="mdi-close" />
                    <v-tooltip activator="parent">Close</v-tooltip>
                </IconButton>
            </div>

            <div class="d-flex flex-column flex-sm-row align-stretch align-sm-center ma-3">
                <GropiusUserAutocomplete label="Add user" hide-details autofocus @selected-item="addUser($event.id)" />
                <v-switch
                    v-model="allUsers"
                    label="Grant permission to all users"
                    class="mt-2 mt-sm-0 ml-sm-10"
                    @update:model-value="updateAllUsers"
                />
            </div>
            <v-divider class="my-2" />
            <PaginatedList
                name="users"
                :item-manager="itemManager"
                :sort-fields="sortFields"
                :to="() => undefined"
                :dependencies="modifiedUsers"
            >
                <template #item="{ item }">
                    <div class="d-flex align-center my-2">
                        <User :user="item" size="x-large" />
                        <v-spacer />
                        <IconButton>
                            <v-icon icon="mdi-close" />
                            <ConfirmationDialog
                                :title="`Remove user from permission?`"
                                :message="`Are you sure you want to remove the user from this permission}?`"
                                confirm-text="Remove"
                                @confirm="removeUser(item.id)"
                            />
                            <v-tooltip activator="parent" location="bottom">Remove user from permission</v-tooltip>
                        </IconButton>
                    </div>
                </template>
            </PaginatedList>
        </v-card>
    </v-dialog>
</template>
<script setup lang="ts" generic="T">
import { queryNode, request } from "@/gql/client";
import { graphql } from "@/gql";
import { type PropType, computed, ref, watch } from "vue";
import PaginatedList from "../PaginatedList.vue";
import { type DefaultUserInfoFragment, type GropiusUserOrder, type GropiusUserOrderField } from "@/gql/graphql";
import User from "../info/User.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";
import GropiusUserAutocomplete from "../input/GropiusUserAutocomplete.vue";
import type { IdObject } from "@/util/types";
import type { UpdatePermissionFunction } from "../PermissionList.vue";
import { withErrorMessage } from "@/util/withErrorMessage";
import { ItemManager } from "@/util/itemManager";

const getPermissionUserListQuery = graphql(`
    query getPermissionUserList($orderBy: [GropiusUserOrder!]!, $count: Int!, $skip: Int!, $permission: ID!) {
        node(id: $permission) {
            ... on BasePermission {
                users(orderBy: $orderBy, first: $count, skip: $skip) {
                    nodes {
                        ...DefaultUserInfo
                    }
                    totalCount
                }
            }
        }
    }
`);

const getFilteredPermissionUserListQuery = graphql(`
    query getFilteredPermissionUserList($query: String!, $count: Int!, $permission: ID!) {
        searchGropiusUsers(
            query: $query
            first: $count
            filter: { permissions: { any: { id: { eq: $permission } } } }
        ) {
            ...DefaultUserInfo
        }
    }
`);

const props = defineProps({
    updatePermission: {
        type: Function as PropType<UpdatePermissionFunction<T>>,
        required: true
    }
});

const emit = defineEmits<{
    (event: "updated-permission"): void;
}>();

const model = defineModel({
    type: Object as PropType<(IdObject & { allUsers: boolean }) | null>,
    required: false
});

const allUsers = ref(model.value?.allUsers ?? false);

watch(model, (newModel) => {
    if (newModel != null) {
        allUsers.value = newModel.allUsers;
    }
});

const managePermissionUsersDialog = computed({
    get: () => model.value != null,
    set: (value) => {
        if (!value) {
            model.value = null;
        }
    }
});

const modifiedUsers = ref<string[]>([]);

async function removeUser(id: string) {
    await withErrorMessage(async () => {
        return props.updatePermission({
            id: model.value!.id,
            removedUsers: [id]
        });
    }, "Failed to remove user from permission");
    modifiedUsers.value.push(id);
    emit("updated-permission");
}

async function addUser(id: string) {
    await withErrorMessage(async () => {
        return props.updatePermission({
            id: model.value!.id,
            addedUsers: [id]
        });
    }, "Failed to add user to permission");
    modifiedUsers.value.push(id);
    emit("updated-permission");
}

async function updateAllUsers(checked: boolean | null) {
    const newValue = checked ?? false;
    try {
        await withErrorMessage(async () => {
            return props.updatePermission({
                id: model.value!.id,
                allUsers: newValue
            });
        }, "Failed to update all users permission setting");
    } catch (e) {
        allUsers.value = !newValue;
        throw e;
    }
    emit("updated-permission");
}

const sortFields: Record<string, GropiusUserOrderField | GropiusUserOrderField[]> = {
    Username: "USERNAME",
    "Display name": "DISPLAY_NAME",
    "[Default]": "ID"
};

class UserItemManager extends ItemManager<DefaultUserInfoFragment, GropiusUserOrderField> {
    protected async fetchItems(
        filter: string | undefined,
        orderBy: GropiusUserOrder[],
        count: number,
        page: number
    ): Promise<[DefaultUserInfoFragment[], number]> {
        if (filter == undefined) {
            const permission = await queryNode(getPermissionUserListQuery, "ComponentPermission", {
                orderBy,
                count,
                skip: page * count,
                permission: model.value!.id
            });
            if (permission) {
                return [permission.users.nodes, permission.users.totalCount];
            }
        } else {
            const res = await request(getFilteredPermissionUserListQuery, {
                query: filter,
                count,
                permission: model.value!.id
            });
            if (res) {
                return [res.searchGropiusUsers, res.searchGropiusUsers.length];
            }
        }
        return [[], 0];
    }
}
const itemManager: ItemManager<DefaultUserInfoFragment, GropiusUserOrderField> = new UserItemManager();
</script>
<style scoped lang="scss">
@use "@/styles/settings.scss";
@use "@/styles/breakpoints";

.manage-permission-users-dialog {
    width: min(750px, calc(100vw - 3 * settings.$side-bar-width));
    max-height: 75vh;

    /* the dialog scrolls as a whole there, with the on-screen keyboard no height would be left for the list alone */
    @media #{breakpoints.$phone} {
        :deep(.paginated-list) {
            flex-shrink: 0;
            min-height: max-content;
        }
    }
}
</style>
