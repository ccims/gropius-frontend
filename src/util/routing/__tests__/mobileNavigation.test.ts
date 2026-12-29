import { strict as assert } from "node:assert";
import { test } from "node:test";
import { backStep, isMainPage, type NavigationState } from "../mobileNavigation";

const project = {
    tabs: ["/projects/p", "/projects/p/details", "/projects/p/issues", "/projects/p/boards"],
    title: ["/projects", "/projects/p"]
};

function step(state: Partial<NavigationState> & { path: string }) {
    return backStep({ ...project, ...state });
}

test("a tab leads to the list, no matter which tab was open before", () => {
    assert.deepEqual(step({ path: "/projects/p/issues", previous: "/projects/p" }), { to: "/projects" });
    assert.deepEqual(step({ path: "/projects/p" }), { to: "/projects" });
});

test("the list keeps its filters if it is the previous page", () => {
    assert.equal(step({ path: "/projects/p", previous: "/projects?q=pay" }), "history");
});

test("an issue leads to where it was opened", () => {
    assert.equal(step({ path: "/projects/p/issues/i", previous: "/" }), "history");
    assert.deepEqual(step({ path: "/projects/p/issues/i" }), { to: "/projects/p/issues" });
});

test("a section leads to the list of sections", () => {
    const sectionList = "/projects/p/details";
    const labels = { path: "/projects/p/details/labels", sectionList };
    assert.equal(step({ ...labels, previous: "/projects/p/details" }), "history");
    assert.deepEqual(step({ ...labels, previous: "/projects/p/details?section=general" }), { to: sectionList });
    assert.deepEqual(step({ ...labels, previous: "/" }), { to: sectionList });
    assert.deepEqual(step({ path: sectionList, sectionList }), { to: sectionList });
});

test("a page without tabs leads to the level above", () => {
    const version = {
        path: "/components/c/versions/v",
        tabs: [],
        title: ["/components", "/components/c", "/components/c/versions/v"]
    };
    assert.deepEqual(step(version), { to: "/components/c" });
    assert.equal(step({ ...version, previous: "/components/c/versions" }), "history");
});

test("an interface leads to the page of the component it was opened from", () => {
    const own = "/components/c/interface-specifications/s";
    const specification = {
        path: own,
        tabs: [own, `${own}/details`],
        title: ["/components", "/components/c", own]
    };
    assert.equal(step({ ...specification, previous: "/components/c/details/interface-specifications" }), "history");
    assert.deepEqual(step({ ...specification, previous: `${own}/details` }), { to: "/components/c" });
    assert.deepEqual(step({ ...specification, previous: "/" }), { to: "/components/c" });
});

test("only the pages of the tabs are main pages", () => {
    assert.ok(isMainPage({ ...project, path: "/projects/p/details" }));
    assert.ok(!isMainPage({ ...project, path: "/projects/p/details", sectionList: "/projects/p/details" }));
    assert.ok(!isMainPage({ ...project, path: "/projects/p/issues/i" }));
});

test("the notifications lead to where they were opened, or home", () => {
    const inbox = {
        path: "/notifications",
        tabs: ["/notifications", "/notifications/settings"],
        title: ["/notifications", "/notifications"]
    };
    assert.equal(backStep({ ...inbox, previous: "/projects/p?item=1" }), "history");
    assert.deepEqual(backStep({ ...inbox, previous: "/notifications/settings" }), { to: "/" });
    assert.deepEqual(backStep(inbox), { to: "/" });
    assert.deepEqual(backStep({ ...inbox, path: "/notifications/settings", previous: "/" }), { to: "/notifications" });
});
