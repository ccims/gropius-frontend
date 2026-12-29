import type { PropagationIssueTemplateFragment } from "@/gql/graphql";

export interface SelectableItem {
    id: string;
    name: string;
    description?: string;
}

/** What the templates have of something, e.g. their types, each of them once */
export function itemsOf(
    templates: PropagationIssueTemplateFragment[],
    nodes: (template: PropagationIssueTemplateFragment) => { id: string; name: string }[]
): SelectableItem[] {
    const items = new Map<string, SelectableItem>();
    for (const template of templates) {
        for (const { id, name } of nodes(template)) {
            items.set(id, { id, name, description: template.name });
        }
    }
    return [...items.values()];
}
