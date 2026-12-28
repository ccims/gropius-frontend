import { graphql } from "@/gql";
import { requestThrow } from "@/gql/client";
import type { InboxEntryInfoFragment, NotificationState, UserNotificationFilterInput } from "@/gql/graphql";

export type InboxEntry = InboxEntryInfoFragment;

const getInboxQuery = graphql(`
    query getInbox($filter: UserNotificationFilterInput, $count: Int!, $skip: Int!) {
        notifications(filter: $filter, first: $count, skip: $skip) {
            nodes {
                ...InboxEntryInfo
            }
            totalCount
        }
    }
`);

const getUnreadNotificationCountQuery = graphql(`
    query getUnreadNotificationCount {
        unreadNotificationCount
    }
`);

const updateNotificationsMutation = graphql(`
    mutation updateNotifications($ids: [String!]!, $state: NotificationState!) {
        updateNotifications(input: { ids: $ids, state: $state }) {
            unreadCount
        }
    }
`);

const markAllNotificationsReadMutation = graphql(`
    mutation markAllNotificationsRead($until: DateTime!) {
        markAllNotificationsRead(input: { until: $until }) {
            unreadCount
        }
    }
`);

const markIssueNotificationsReadMutation = graphql(`
    mutation markIssueNotificationsRead($issue: ID!) {
        markIssueNotificationsRead(input: { issue: $issue }) {
            unreadCount
        }
    }
`);

export async function fetchInbox(
    filter: UserNotificationFilterInput,
    count: number,
    skip: number
): Promise<[InboxEntry[], number]> {
    const { notifications } = await requestThrow(getInboxQuery, { filter, count, skip });
    return [notifications.nodes, notifications.totalCount];
}

export async function fetchUnreadCount(): Promise<number> {
    return (await requestThrow(getUnreadNotificationCountQuery)).unreadNotificationCount;
}

/** The changes return how many entries are unread afterwards */
export async function updateEntries(ids: string[], state: NotificationState): Promise<number> {
    return (await requestThrow(updateNotificationsMutation, { ids, state })).updateNotifications.unreadCount;
}

export async function markAllEntriesRead(until: Date): Promise<number> {
    const res = await requestThrow(markAllNotificationsReadMutation, { until: until.toISOString() });
    return res.markAllNotificationsRead.unreadCount;
}

export async function markIssueEntriesRead(issue: string): Promise<number> {
    return (await requestThrow(markIssueNotificationsReadMutation, { issue })).markIssueNotificationsRead.unreadCount;
}
