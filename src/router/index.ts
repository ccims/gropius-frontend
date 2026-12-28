// Composables
import { onAnyEnter, onLoginEnter } from "@/router/navigationGuards";
import { closeOverlaysOnBack } from "@/util/routing/closeOnBack";
import { scrollBehavior } from "@/util/routing/scrollBehavior";
import { templateRouteParam, type TemplateKind } from "@/util/templates";
import Login from "@/views/Login.vue";
import { type RouteComponent, type RouteRecordRaw, createRouter, createWebHistory } from "vue-router";

/**
 * The list route of the templates of one kind.
 */
function templateListRoute(kind: TemplateKind, path: string): RouteRecordRaw {
    return {
        path,
        name: `templates-${kind}`,
        component: () => import("../views/home/Templates/Templates.vue"),
        props: { kind }
    };
}

/**
 * The details routes of the templates of one kind.
 * Every kind has a general, a field specifications and a danger page, `pages` are the ones specific
 * to the kind, including the pages of its sub templates.
 */
function templateDetailsRoutes(kind: TemplateKind, pages: RouteRecordRaw[]): RouteRecordRaw {
    const detailsRoute = (page: string, component: () => Promise<RouteComponent>): RouteRecordRaw => ({
        path: page,
        name: `${kind}-template-details-${page}`,
        component,
        props: { kind }
    });
    return {
        path: `/templates/${kind}/:${templateRouteParam}`,
        component: () => import("../views/home/Templates/TemplateRoot.vue"),
        props: { kind },
        children: [
            {
                path: "",
                name: `${kind}-template`,
                redirect: { name: `${kind}-template-details-general` }
            },
            {
                path: "details",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: `${kind}-template-details-general`,
                        component: () => import("../views/home/Templates/TemplateGeneral.vue"),
                        props: { kind }
                    },
                    ...pages,
                    detailsRoute(
                        "field-specifications",
                        () => import("../views/home/Templates/TemplateFieldSpecifications.vue")
                    ),
                    detailsRoute("danger", () => import("../views/home/Templates/TemplateDanger.vue"))
                ]
            }
        ]
    };
}

/**
 * A details route showing the sub template of a template.
 */
function subTemplateRoute(kind: TemplateKind, page: string, subTemplate: string): RouteRecordRaw {
    return {
        path: page,
        name: `${kind}-template-details-${page}`,
        component: () => import("../views/home/Templates/SubTemplateDetails.vue"),
        props: { subTemplate }
    };
}

const routes: RouteRecordRaw[] = [
    {
        path: "/",
        component: () => import("../views/home/Root.vue"),
        children: [
            {
                path: "",
                name: "home",
                component: () => import("../views/home/Home.vue")
            }
        ]
    },
    {
        path: "/",
        component: () => import("../views/home/Root.vue"),
        children: [
            {
                path: "components",
                name: "components",
                component: () => import("../views/home/Components.vue")
            },
            {
                path: "projects",
                name: "projects",
                component: () => import("../views/home/Projects.vue")
            },
            {
                path: "imss",
                name: "imss",
                component: () => import("../views/home/IMSs.vue")
            },
            {
                path: "templates",
                name: "templates",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    templateListRoute("issue", ""),
                    templateListRoute("component", "component"),
                    templateListRoute("artefact", "artefact"),
                    templateListRoute("interface-specification", "interface-specification"),
                    templateListRoute("relation", "relation")
                ]
            },
            {
                path: "admin",
                name: "admin",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "admin-permissions",
                        component: () => import("../views/admin/Permissions.vue")
                    },
                    {
                        path: "strategy-instances",
                        name: "admin-strategy-instances",
                        component: () => import("../views/admin/StrategyInstances.vue")
                    },
                    {
                        path: "auth-clients",
                        name: "admin-auth-clients",
                        component: () => import("../views/admin/AuthClients.vue")
                    },
                    {
                        path: "legal-information",
                        name: "admin-legal-information",
                        component: () => import("../views/admin/LegalInformation.vue")
                    },
                    {
                        path: "graphiql",
                        name: "admin-graphiql",
                        meta: { fixedLayout: true },
                        component: () => import("../views/admin/GraphiQL.vue")
                    }
                ]
            }
        ]
    },
    templateDetailsRoutes("issue", [
        {
            path: "issue-attributes",
            name: "issue-template-details-issue-attributes",
            component: () => import("../views/home/Templates/issueTemplate/IssueAttributes.vue")
        },
        {
            path: "linkage-attributes",
            name: "issue-template-details-linkage-attributes",
            component: () => import("../views/home/Templates/issueTemplate/LinkageAttributes.vue")
        }
    ]),
    templateDetailsRoutes("component", [
        {
            path: "interface-specifications",
            name: "component-template-details-interface-specifications",
            component: () => import("../views/home/Templates/componentTemplate/InterfaceSpecifications.vue")
        },
        {
            path: "dependency-types",
            name: "component-template-details-dependency-types",
            component: () => import("../views/home/Templates/componentTemplate/DependencyTypes.vue")
        },
        subTemplateRoute("component", "component-version", "componentVersion")
    ]),
    templateDetailsRoutes("interface-specification", [
        {
            path: "components",
            name: "interface-specification-template-details-components",
            component: () => import("../views/home/Templates/interfaceSpecificationTemplate/Components.vue")
        },
        subTemplateRoute("interface-specification", "interface-specification-version", "interfaceSpecificationVersion"),
        subTemplateRoute("interface-specification", "interface-part", "interfacePart")
    ]),
    templateDetailsRoutes("relation", [
        {
            path: "relation-conditions",
            name: "relation-template-details-relation-conditions",
            component: () => import("../views/home/Templates/relationTemplate/RelationConditions.vue")
        }
    ]),
    templateDetailsRoutes("artefact", []),
    {
        path: "/components/:trackable",
        component: () => import("../views/component/Root.vue"),
        children: [
            {
                path: "",
                name: "component",
                component: () => import("../views/component/Home.vue")
            }
        ]
    },
    {
        path: "/components/:trackable",
        component: () => import("../views/component/Root.vue"),
        children: [
            {
                path: "details",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "component-details-general",
                        component: () => import("../views/component/details/General.vue")
                    },
                    {
                        path: "interface-specifications",
                        name: "component-details-interfaces",
                        component: () => import("../views/component/details/Interfaces.vue")
                    },
                    {
                        path: "labels",
                        name: "component-details-labels",
                        component: () => import("../views/trackable/Labels.vue")
                    },
                    {
                        path: "sync",
                        name: "component-details-sync",
                        component: () => import("../views/trackable/IMSProjects.vue")
                    },
                    {
                        path: "permissions",
                        name: "component-details-permissions",
                        component: () => import("../views/component/details/Permissions.vue")
                    },
                    {
                        path: "danger",
                        name: "component-details-danger",
                        component: () => import("../views/component/details/Danger.vue")
                    }
                ]
            },
            {
                path: "interface-specifications/:interfaceSpecification",
                name: "interface-specification-versions",
                component: () => import("../views/component/interfaces/version/Versions.vue")
            },
            {
                path: "interface-specifications/:interfaceSpecification",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "details",
                        component: () => import("../views/RouterOnly.vue"),
                        children: [
                            {
                                path: "",
                                name: "interface-specification-details-general",
                                component: () => import("../views/component/interfaces/details/General.vue")
                            },
                            {
                                path: "danger",
                                name: "interface-specification-details-danger",
                                component: () => import("../views/component/interfaces/details/Danger.vue")
                            }
                        ]
                    },
                    {
                        path: "versions/:interfaceSpecificationVersion",
                        component: () => import("../views/RouterOnly.vue"),
                        children: [
                            {
                                path: "",
                                name: "interface-specification-version-general",
                                component: () => import("../views/component/interfaces/version/General.vue")
                            },
                            {
                                path: "danger",
                                name: "interface-specification-version-danger",
                                component: () => import("../views/component/interfaces/version/Danger.vue")
                            }
                        ]
                    }
                ]
            },
            {
                path: "versions",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "component-versions",
                        component: () => import("../views/component/version/Versions.vue")
                    },
                    {
                        path: ":version",
                        component: () => import("../views/RouterOnly.vue"),
                        children: [
                            {
                                path: "",
                                name: "component-version-general",
                                component: () => import("../views/component/version/General.vue")
                            },
                            {
                                path: "interfaces",
                                name: "component-version-interfaces",
                                component: () => import("../views/component/version/Interfaces.vue")
                            },
                            {
                                path: "danger",
                                name: "component-version-danger",
                                component: () => import("../views/component/version/Danger.vue")
                            }
                        ]
                    }
                ]
            },
            {
                path: "issues",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "component-issues",
                        component: () => import("../views/issue/Issues.vue")
                    },
                    {
                        path: ":issue",
                        name: "component-issue",
                        meta: { actionInHeader: true },
                        component: () => import("../views/issue/Issue.vue")
                    }
                ]
            },
            {
                path: "boards",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "component-issue-boards",
                        component: () => import("../views/trackable/IssueBoards.vue")
                    },
                    {
                        path: ":board",
                        name: "component-issue-board",
                        meta: { fixedLayout: true },
                        component: () => import("../views/trackable/IssueBoard.vue")
                    }
                ]
            }
        ]
    },
    {
        path: "/projects/:trackable",
        component: () => import("../views/project/Root.vue"),
        children: [
            {
                path: "",
                name: "project",
                meta: { fixedLayout: true },
                component: () => import("../views/project/Home.vue")
            }
        ]
    },
    {
        path: "/projects/:trackable",
        component: () => import("../views/project/Root.vue"),
        children: [
            {
                path: "details",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "project-details-general",
                        component: () => import("../views/project/details/General.vue")
                    },
                    {
                        path: "views",
                        name: "project-details-views",
                        component: () => import("../views/project/details/Views.vue")
                    },
                    {
                        path: "labels",
                        name: "project-details-labels",
                        component: () => import("../views/trackable/Labels.vue")
                    },
                    {
                        path: "sync",
                        name: "project-details-sync",
                        component: () => import("../views/trackable/IMSProjects.vue")
                    },
                    {
                        path: "propagation",
                        name: "project-details-propagation",
                        component: () => import("../views/project/details/Propagation.vue")
                    },
                    {
                        path: "permissions",
                        name: "project-details-permissions",
                        component: () => import("../views/project/details/Permissions.vue")
                    },
                    {
                        path: "danger",
                        name: "project-details-danger",
                        component: () => import("../views/project/details/Danger.vue")
                    }
                ]
            },
            {
                path: "issues",
                name: "project-issues",
                component: () => import("../views/issue/Issues.vue")
            },
            {
                path: "issues",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "project-issues",
                        component: () => import("../views/issue/Issues.vue")
                    },
                    {
                        path: ":issue",
                        name: "project-issue",
                        meta: { actionInHeader: true },
                        component: () => import("../views/issue/Issue.vue")
                    }
                ]
            },
            {
                path: "component-issues",
                name: "project-component-issues",
                component: () => import("../views/project/ComponentIssues.vue")
            },
            {
                path: "boards",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "project-issue-boards",
                        component: () => import("../views/trackable/IssueBoards.vue")
                    },
                    {
                        path: ":board",
                        name: "project-issue-board",
                        meta: { fixedLayout: true },
                        component: () => import("../views/trackable/IssueBoard.vue")
                    }
                ]
            }
        ]
    },
    {
        path: "/imss/:ims",
        component: () => import("../views/ims/Root.vue"),
        children: [
            {
                path: "",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "ims",
                        component: () => import("../views/ims/project/Projects.vue")
                    },
                    {
                        path: "project/:project",
                        component: () => import("../views/RouterOnly.vue"),
                        children: [
                            {
                                path: "",
                                name: "ims-project-general",
                                component: () => import("../views/ims/project/General.vue")
                            },
                            {
                                path: "sync",
                                name: "ims-project-sync",
                                component: () => import("../views/ims/project/Sync.vue")
                            },
                            {
                                path: "sync/mapping",
                                name: "ims-project-sync-mapping",
                                component: () => import("../views/ims/project/Sync.vue")
                            },
                            {
                                path: "sync/preview",
                                name: "ims-project-sync-preview",
                                component: () => import("../views/ims/project/Sync.vue")
                            },
                            {
                                path: "sync/actions",
                                name: "ims-project-sync-actions",
                                component: () => import("../views/ims/project/Sync.vue")
                            },
                            {
                                path: "danger",
                                name: "ims-project-danger",
                                component: () => import("../views/ims/project/Danger.vue")
                            }
                        ]
                    }
                ]
            }
        ]
    },
    {
        path: "/imss/:ims",
        component: () => import("../views/ims/Root.vue"),
        children: [
            {
                path: "details",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "ims-details-general",
                        component: () => import("../views/ims/details/General.vue")
                    },
                    {
                        path: "permissions",
                        name: "ims-details-permissions",
                        component: () => import("../views/ims/details/Permissions.vue")
                    },
                    {
                        path: "danger",
                        name: "ims-details-danger",
                        component: () => import("../views/ims/details/Danger.vue")
                    }
                ]
            }
        ]
    },
    {
        path: "/notifications",
        component: () => import("../views/notification/Root.vue"),
        children: [
            {
                // of its own, so that the tab of the inbox is not active on the settings, too
                path: "",
                component: () => import("../views/RouterOnly.vue"),
                children: [
                    {
                        path: "",
                        name: "notifications",
                        meta: { actionInHeader: true },
                        component: () => import("../views/notification/Inbox.vue")
                    }
                ]
            },
            {
                path: "settings",
                name: "notification-settings",
                component: () => import("../views/notification/Settings.vue")
            }
        ]
    },
    {
        path: "/graphiql",
        meta: { fixedLayout: true },
        component: () => import("../views/graphiql/Root.vue"),
        children: [
            {
                path: "",
                component: () => import("../views/admin/GraphiQL.vue")
            }
        ]
    },
    {
        path: "/login",
        name: "login",
        meta: { fixedLayout: true },
        // not loaded on demand, as it is also shown if there is no connection
        component: Login,
        beforeEnter: onLoginEnter
    },
    {
        path: "/attachments/:attachment",
        name: "attachment",
        component: () => import("../views/Attachment.vue")
    },
    {
        path: "/legal-information/:legalInformation",
        name: "legal-information",
        component: () => import("../views/LegalInformation.vue")
    },
    {
        path: "/:path(.*)*",
        name: "not-found",
        component: () => import("../views/NotFound.vue")
    }
];

const router = createRouter({
    history: createWebHistory(process.env.BASE_URL),
    routes,
    scrollBehavior
});

closeOverlaysOnBack(router);
router.beforeEach(onAnyEnter);

export default router;
