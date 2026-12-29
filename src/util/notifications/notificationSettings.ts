import { graphql } from "@/gql";
import { requestThrow } from "@/gql/client";
import type {
    NotificationLevel,
    NotificationPlaceKind,
    NotificationSettingInfoFragment,
    NotificationTopic
} from "@/gql/graphql";
import { isSchemaMismatch } from "@/util/sync/syncApi";
import { shallowRef } from "vue";
import type { RouteLocationRaw } from "vue-router";

/** What the current user is notified about for a node */
export type NotificationSetting = NotificationSettingInfoFragment;
export type NotificationPlace = NotificationSetting["target"];

/** With eyes and not bells, as a bell stands for the inbox */
export const notificationLevelInfos: Record<NotificationLevel, { title: string; icon: string; description: string }> = {
    PARTICIPATING: {
        title: "Participating",
        icon: "mdi-eye-outline",
        description: "Mentions, assignments and issues you take part in"
    },
    ALL: {
        title: "Everything",
        icon: "mdi-eye",
        description: ""
    },
    CUSTOM: {
        title: "Custom",
        icon: "mdi-eye-settings",
        description: "Participating, and topics you choose"
    },
    IGNORE: {
        title: "Ignore",
        icon: "mdi-eye-off",
        description: "Not even mentions"
    }
};

export const notificationTopicNames: Record<NotificationTopic, string> = {
    NEW_ISSUES: "New issues",
    COMMENTS: "Comments",
    STATE_CHANGES: "State changes",
    SYNC_FAILURES: "Sync failures",
    SYNC_ISSUES: "Issues that cannot be synced"
};

const issueTopics: NotificationTopic[] = ["NEW_ISSUES", "COMMENTS", "STATE_CHANGES"];
const syncTopics: NotificationTopic[] = ["SYNC_FAILURES", "SYNC_ISSUES"];

/** The topics that can be chosen for a node */
export function topicsOf(kind: NotificationPlaceKind): NotificationTopic[] {
    switch (kind) {
        case "COMPONENT":
        case "PROJECT":
            return issueTopics;
        case "IMS":
        case "IMS_PROJECT":
            return syncTopics;
        case "ISSUE":
            return [];
    }
}

/** What a level means for a node in a few words, may be empty. An IMS is only about its sync. */
export function levelDescription(level: NotificationLevel, kind: NotificationPlaceKind): string {
    const isSync = kind == "IMS" || kind == "IMS_PROJECT";
    if (isSync && level == "PARTICIPATING") {
        return "If you are responsible for the sync";
    }
    if (kind == "PROJECT" && level == "IGNORE") {
        return "Only the project, not its components";
    }
    return isSync && level == "IGNORE" ? "" : notificationLevelInfos[level].description;
}

/** What a node without an own setting follows, undefined for what cannot follow anything */
const followed: Record<NotificationPlaceKind, string | undefined> = {
    COMPONENT: "its projects",
    PROJECT: undefined,
    IMS: undefined,
    IMS_PROJECT: "its IMS",
    ISSUE: "its components and projects"
};

export interface LevelChoice {
    /** Null: no own setting */
    level: NotificationLevel | null;
    title: string;
    icon: string;
    description: string;
    active: boolean;
}

/** The levels to choose from for a node */
export function levelChoices(setting: NotificationSetting): LevelChoice[] {
    const { ownLevel, target } = setting;
    const choice = (level: NotificationLevel): LevelChoice => ({
        level,
        title: notificationLevelInfos[level].title,
        icon: notificationLevelInfos[level].icon,
        description: levelDescription(level, target.kind),
        active: ownLevel == level
    });
    if (followed[target.kind] == undefined) {
        const participating = {
            ...choice("PARTICIPATING"),
            level: null,
            title: "Participating (default)",
            active: ownLevel == undefined || ownLevel == "PARTICIPATING"
        };
        return [participating, choice("ALL"), choice("CUSTOM"), choice("IGNORE")];
    }
    const from = inheritedFromText(setting);
    const byDefault: LevelChoice = {
        level: null,
        title: "Default",
        icon: "mdi-arrow-up-left",
        description: from == undefined ? `Like ${followed[target.kind]}` : `${levelText(setting)}, ${from}`,
        active: ownLevel == undefined
    };
    const levels: NotificationLevel[] =
        target.kind == "ISSUE" ? ["ALL", "IGNORE"] : ["PARTICIPATING", "ALL", "CUSTOM", "IGNORE"];
    return [byDefault, ...levels.map(choice)];
}

/** The nodes the setting comes from. The user may not be allowed to see them. */
export function inheritedFromText(setting: Pick<NotificationSetting, "ownLevel" | "level" | "inheritedFrom">) {
    if (setting.ownLevel != undefined) {
        return undefined;
    }
    const names = setting.inheritedFrom.map(({ name }) => name);
    if (names.length > 2) {
        return `from ${names[0]} and ${names.length - 1} others`;
    }
    if (names.length > 0) {
        return `from ${names.join(" and ")}`;
    }
    return setting.level == "PARTICIPATING" ? undefined : "from another setting";
}

/** "Everything", or the topics */
export function levelText({ level, topics }: Pick<NotificationSetting, "level" | "topics">): string {
    return level == "CUSTOM" && topics.length > 0
        ? topics.map((topic) => notificationTopicNames[topic]).join(", ")
        : notificationLevelInfos[level].title;
}

/** For a button that shows only an icon */
export function settingDescription(setting: NotificationSetting): string {
    const from = inheritedFromText(setting);
    return `Notifications: ${levelText(setting)}${from == undefined ? "" : `, ${from}`}`;
}

/** What the user is notified about for an issue and why, in a few words */
export function issueSettingSummary(
    setting: Pick<NotificationSetting, "ownLevel" | "level" | "topics" | "inheritedFrom">
) {
    if (setting.ownLevel != undefined) {
        return setting.ownLevel == "IGNORE" ? "Muted" : "Subscribed";
    }
    const from = inheritedFromText(setting);
    const text = setting.level == "IGNORE" ? "Ignored" : levelText(setting);
    return from == undefined ? text : `${text}, ${from}`;
}

/** The same as an explanation */
export function issueSettingText(
    setting: Pick<NotificationSetting, "ownLevel" | "level" | "topics" | "inheritedFrom">
) {
    if (setting.ownLevel == "IGNORE") {
        return "You muted this issue. You are not notified, not even if somebody mentions you.";
    }
    if (setting.ownLevel != undefined) {
        return "You subscribed to this issue. You are notified about every comment and state change.";
    }
    const from = inheritedFromText(setting);
    const because = from == undefined ? "" : ` This setting comes ${from}.`;
    switch (setting.level) {
        case "IGNORE":
            return `You are not notified about this issue.${because}`;
        case "ALL":
            return `You are notified about every comment and state change.${because}`;
        case "CUSTOM":
            return `You are notified if it concerns you, and about: ${levelText(setting)}.${because}`;
        case "PARTICIPATING":
            return `You are notified if you take part in this issue, are assigned or mentioned.${because}`;
    }
}

type PlaceId = Pick<NotificationPlace, "id" | "kind">;

/** Undefined if the page of the node is below one the user cannot read */
export function placeRoute({ id, kind, parent }: PlaceId & { parent?: PlaceId | null }): RouteLocationRaw | undefined {
    switch (kind) {
        case "COMPONENT":
            return { name: "component", params: { trackable: id } };
        case "PROJECT":
            return { name: "project", params: { trackable: id } };
        case "IMS":
            return { name: "ims", params: { ims: id } };
        case "IMS_PROJECT":
            return parent?.kind == "IMS"
                ? { name: "ims-project-general", params: { ims: parent.id, project: id } }
                : undefined;
        case "ISSUE":
            return parent?.kind == "COMPONENT" || parent?.kind == "PROJECT"
                ? {
                      name: parent.kind == "COMPONENT" ? "component-issue" : "project-issue",
                      params: { trackable: parent.id, issue: id }
                  }
                : undefined;
    }
}

export const placeKindInfos: Record<NotificationPlaceKind, { name: string; icon: string }> = {
    COMPONENT: { name: "Component", icon: "$component" },
    PROJECT: { name: "Project", icon: "$project" },
    IMS: { name: "IMS", icon: "$ims" },
    IMS_PROJECT: { name: "IMS project", icon: "mdi-sync" },
    ISSUE: { name: "Issue", icon: "$issue" }
};

graphql(`
    fragment NotificationSettingInfo on NotificationSetting {
        target {
            id
            kind
            name
            parent {
                id
                kind
                name
            }
        }
        ownLevel
        level
        topics
        inheritedFrom {
            id
            kind
            name
        }
    }
`);

const getNotificationSettingQuery = graphql(`
    query getNotificationSetting($target: ID!) {
        notificationSetting(target: $target) {
            ...NotificationSettingInfo
        }
    }
`);

const getNotificationSettingsQuery = graphql(`
    query getNotificationSettings($search: String, $first: Int!, $skip: Int!) {
        notificationSettings(search: $search, first: $first, skip: $skip) {
            nodes {
                ...NotificationSettingInfo
            }
            totalCount
        }
    }
`);

const updateNotificationSettingMutation = graphql(`
    mutation updateNotificationSetting($input: UpdateNotificationSettingInput!) {
        updateNotificationSetting(input: $input) {
            notificationSetting {
                ...NotificationSettingInfo
            }
        }
    }
`);

/** Changes with every new setting: the one of a project is also used for its components and issues */
export const settingsVersion = shallowRef(0);

/** Null if the backend has no notifications */
export async function fetchNotificationSetting(target: string): Promise<NotificationSetting | null> {
    try {
        return (await requestThrow(getNotificationSettingQuery, { target })).notificationSetting;
    } catch (error) {
        if (isSchemaMismatch(error)) {
            return null;
        }
        throw error;
    }
}

/** The own settings of the user, null if the backend has no notifications */
export async function fetchNotificationSettings(
    search: string,
    first: number,
    skip: number
): Promise<{ nodes: NotificationSetting[]; totalCount: number } | null> {
    try {
        const variables = { search: search.trim() || null, first, skip };
        return (await requestThrow(getNotificationSettingsQuery, variables)).notificationSettings;
    } catch (error) {
        if (isSchemaMismatch(error)) {
            return null;
        }
        throw error;
    }
}

/**
 * Saves the own setting for a node
 *
 * @param level null removes it
 * @param topics for the level CUSTOM
 */
export async function saveNotificationSetting(
    target: string,
    level: NotificationLevel | null,
    topics: NotificationTopic[] = []
): Promise<NotificationSetting> {
    const input = { target, level, ...(level == "CUSTOM" ? { topics } : {}) };
    const { updateNotificationSetting } = await requestThrow(updateNotificationSettingMutation, { input });
    settingsVersion.value++;
    return updateNotificationSetting.notificationSetting;
}
