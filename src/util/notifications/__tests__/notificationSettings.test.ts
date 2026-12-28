/** Tests of the texts and choices of the notification settings, and of their requests */
import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { createPinia, setActivePinia } from "pinia";
import {
    fetchNotificationSetting,
    fetchNotificationSettings,
    inheritedFromText,
    issueSettingSummary,
    issueSettingText,
    levelChoices,
    levelText,
    type NotificationSetting,
    placeRoute,
    saveNotificationSetting,
    settingsVersion,
    topicsOf
} from "../notificationSettings";

(globalThis as any).window = { location: { origin: "http://localhost" } };

function setting(kind: NotificationSetting["target"]["kind"], values: Partial<NotificationSetting> = {}) {
    return {
        target: { id: "1", kind, name: "Node", parent: null },
        ownLevel: null,
        level: "PARTICIPATING",
        topics: [],
        inheritedFrom: [],
        ...values
    } as NotificationSetting;
}

const place = (name: string) => ({ id: name, kind: "PROJECT" as const, name });

test("topics fit the kind of the node", () => {
    assert.deepEqual(topicsOf("COMPONENT"), ["NEW_ISSUES", "COMMENTS", "STATE_CHANGES"]);
    assert.deepEqual(topicsOf("IMS_PROJECT"), ["SYNC_FAILURES", "SYNC_ISSUES"]);
    assert.deepEqual(topicsOf("ISSUE"), []);
});

test("a project follows nothing, so its default is participating", () => {
    const choices = levelChoices(setting("PROJECT"));
    assert.deepEqual(
        choices.map(({ level, active }) => [level, active]),
        [
            [null, true],
            ["ALL", false],
            ["CUSTOM", false],
            ["IGNORE", false]
        ]
    );
    assert.ok(levelChoices(setting("IMS", { ownLevel: "PARTICIPATING" }))[0].active);
    assert.ok(levelChoices(setting("IMS", { ownLevel: "IGNORE", level: "IGNORE" }))[3].active);
});

test("a component can follow its projects, or be set to participating in spite of them", () => {
    const inherited = setting("COMPONENT", { level: "ALL", inheritedFrom: [place("Shop")] as any });
    const [byDefault, participating] = levelChoices(inherited);
    assert.equal(byDefault.level, null);
    assert.ok(byDefault.active);
    assert.equal(byDefault.description, "Everything, from Shop");
    assert.equal(participating.level, "PARTICIPATING");
    assert.ok(!participating.active);
});

test("an issue can only be subscribed to or muted", () => {
    assert.deepEqual(
        levelChoices(setting("ISSUE")).map(({ level }) => level),
        [null, "ALL", "IGNORE"]
    );
});

test("the origin of a setting is named if the user may know it", () => {
    assert.equal(inheritedFromText(setting("COMPONENT")), undefined);
    assert.equal(inheritedFromText(setting("COMPONENT", { level: "ALL" })), "from another setting");
    const from = (...names: string[]) =>
        inheritedFromText(setting("COMPONENT", { level: "ALL", inheritedFrom: names.map(place) as any }));
    assert.equal(from("A"), "from A");
    assert.equal(from("A", "B"), "from A and B");
    assert.equal(from("A", "B", "C"), "from A and 2 others");
    assert.equal(inheritedFromText(setting("COMPONENT", { level: "ALL", ownLevel: "ALL" })), undefined);
});

test("texts of the level and of an issue", () => {
    assert.equal(levelText({ level: "CUSTOM", topics: ["COMMENTS", "NEW_ISSUES"] }), "Comments, New issues");
    assert.equal(levelText({ level: "IGNORE", topics: [] }), "Ignore");
    assert.match(issueSettingText(setting("ISSUE", { ownLevel: "IGNORE", level: "IGNORE" })), /muted/);
    assert.match(issueSettingText(setting("ISSUE", { ownLevel: "ALL", level: "ALL" })), /subscribed/);
    assert.match(issueSettingText(setting("ISSUE")), /take part/);
    assert.match(issueSettingText(setting("ISSUE", { level: "ALL" })), /comes from another setting\.$/);
});

test("nodes are opened below their parent, without a readable one not at all", () => {
    const imsProject = { id: "p", kind: "IMS_PROJECT" as const };
    assert.equal(placeRoute({ ...imsProject, parent: null }), undefined);
    assert.deepEqual(placeRoute({ ...imsProject, parent: { id: "i", kind: "IMS" } }), {
        name: "ims-project-general",
        params: { ims: "i", project: "p" }
    });
    assert.deepEqual(placeRoute({ id: "x", kind: "ISSUE", parent: { id: "c", kind: "COMPONENT" } }), {
        name: "component-issue",
        params: { trackable: "c", issue: "x" }
    });
});

function answerWith({ mock }: TestContext, answer: object) {
    setActivePinia(createPinia());
    const variables: any[] = [];
    mock.method(globalThis, "fetch", async (_url: unknown, { body }: { body: string }) => {
        variables.push(JSON.parse(body).variables);
        return new Response(JSON.stringify(answer), { headers: { "Content-Type": "application/json" } });
    });
    return variables;
}

test("topics are only sent for the level custom", async (context) => {
    const variables = answerWith(context, {
        data: { updateNotificationSetting: { notificationSetting: setting("PROJECT") } }
    });
    const version = settingsVersion.value;
    await saveNotificationSetting("1", "CUSTOM", ["COMMENTS"]);
    await saveNotificationSetting("1", "ALL", ["COMMENTS"]);
    await saveNotificationSetting("1", null);
    assert.deepEqual(
        variables.map(({ input }) => input),
        [
            { target: "1", level: "CUSTOM", topics: ["COMMENTS"] },
            { target: "1", level: "ALL" },
            { target: "1", level: null }
        ]
    );
    assert.equal(settingsVersion.value, version + 3);
});

test("a backend without notifications is no error, everything else is", async (context) => {
    answerWith(context, { errors: [{ message: "Validation error (FieldUndefined@[notificationSetting])" }] });
    assert.equal(await fetchNotificationSetting("1"), null);
    assert.equal(await fetchNotificationSettings("", 25, 0), null);
    context.mock.restoreAll();
    answerWith(context, { errors: [{ message: "No permission" }] });
    await assert.rejects(fetchNotificationSetting("1"));
});

test("the line of an issue says what it is and where it comes from", () => {
    const setting = { ownLevel: null, level: "ALL" as const, topics: [], inheritedFrom: [] };
    assert.equal(issueSettingSummary({ ...setting, ownLevel: "ALL" }), "Subscribed");
    assert.equal(issueSettingSummary({ ...setting, ownLevel: "IGNORE", level: "IGNORE" }), "Muted");
    assert.equal(issueSettingSummary(setting), "Everything, from another setting");
    assert.equal(issueSettingSummary({ ...setting, level: "PARTICIPATING" }), "Participating");
    const inheritedFrom = [
        { __typename: "NotificationPlace" as const, id: "c", kind: "COMPONENT" as const, name: "Shop", parent: null }
    ];
    assert.equal(issueSettingSummary({ ...setting, level: "IGNORE", inheritedFrom }), "Ignored, from Shop");
    assert.match(issueSettingText({ ...setting, level: "PARTICIPATING", inheritedFrom }), /comes from Shop/);
});

test("ignoring a project says that its components are not ignored, as they do not follow that", () => {
    assert.match(levelChoices(setting("PROJECT")).at(-1)!.description, /not its components/);
    assert.doesNotMatch(levelChoices(setting("COMPONENT")).at(-1)!.description, /components/);
});
