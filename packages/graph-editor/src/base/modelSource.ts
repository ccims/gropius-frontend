import { ActionHandlerRegistry, LocalModelSource } from "sprotty";
import type {
    Graph,
    GraphLayout,
    ComponentVersion,
    Interface as GropiusInterface,
    Relation as GropiusRelation,
    IssueType as GropiusIssueType,
    IssueRelation as GropiusIssueRelation,
    Selectable as GropiusSelectable,
    ElementLayout,
    RelationLayout
} from "../gropiusModel.js";
import { SegmentLayout } from "../line/model/segmentLayout.js";
import { Root } from "../model/root.js";
import { Component } from "../model/component.js";
import { Interface } from "../model/interface.js";
import { Label } from "../model/label.js";
import { Relation } from "../model/relation.js";
import { UpdateLayoutAction } from "../features/move/updateLayoutAction.js";
import {
    type Action,
    Bounds,
    type SModelElement,
    SelectAction,
    SelectAllAction,
    SetViewportAction
} from "sprotty-protocol";
import type { Element } from "../model/element.js";
import { Chip } from "../model/chip.js";
import { IssueType } from "../model/issueType.js";
import { IssueRelation } from "../model/issueRelation.js";
import { ContextMenu } from "../model/contextMenu.js";
import { SSelectable } from "../smodel/sSelectable.js";
import { CreateRelationAction } from "../features/connect/createRelationAction.js";
import { ConnectAction } from "../features/connect/connectAction.js";
import { CancelConnectAction } from "../features/connect/cancelConnectAction.js";
import { roundToPrecision } from "./roundToPrecision.js";
import { NavigationAction } from "../features/navigation/navigationAction.js";

export abstract class GraphModelSource extends LocalModelSource {
    private layout?: GraphLayout;
    private graph?: Graph;
    private selectedElements: SelectedElement<any>[] = [];

    protected abstract layoutUpdated(partialUpdate: GraphLayout, resultingLayout: GraphLayout): void;

    protected abstract handleSelectionChanged(selectedElements: SelectedElement<any>[]): void;

    protected abstract handleCreateRelation(context: CreateRelationContext): void;

    protected abstract navigateToElement(element: string): void;

    /** Called when the user starts to connect an element to another one, and when this is over */
    protected connectingChanged(_connecting: boolean): void {}

    override initialize(registry: ActionHandlerRegistry): void {
        super.initialize(registry);

        registry.register(UpdateLayoutAction.KIND, this);
        registry.register(SelectAction.KIND, this);
        registry.register(SelectAllAction.KIND, this);
        registry.register(CreateRelationAction.KIND, this);
        registry.register(CancelConnectAction.KIND, this);
        registry.register(NavigationAction.KIND, this);
    }

    override handle(action: Action): void {
        switch (action.kind) {
            case UpdateLayoutAction.KIND: {
                const update = action as UpdateLayoutAction;
                this.layout = {
                    ...(this.layout ?? {}),
                    ...update.partialLayout
                };
                this.layoutUpdated(update.partialLayout, this.layout!);
                this.updateLayoutPartially(update.partialLayout);
                break;
            }
            case SelectAction.KIND: {
                this.handleSelectionChangedAction();
                break;
            }
            case SelectAllAction.KIND: {
                this.handleSelectionChangedAction();
                break;
            }
            case CreateRelationAction.KIND: {
                const createRelationAction = action as CreateRelationAction;
                this.connectingChanged(false);
                this.handleCreateRelation({
                    start: createRelationAction.start,
                    end: createRelationAction.end,
                    cancel: () => {
                        const action: CancelConnectAction = {
                            kind: CancelConnectAction.KIND,
                            relation: createRelationAction.relation
                        };
                        this.actionDispatcher.dispatch(action);
                    }
                });
                break;
            }
            case CancelConnectAction.KIND: {
                const cancelConnectAction = action as CancelConnectAction;
                this.handleCancelConnect(cancelConnectAction);
                break;
            }
            case NavigationAction.KIND: {
                this.navigateToElement((action as NavigationAction).element);
                break;
            }
            default: {
                super.handle(action);
            }
        }
    }

    private handleCancelConnect(cancelConnectAction: CancelConnectAction) {
        this.connectingChanged(false);
        const model = this.model as Root;
        model.children = model.children.filter((child) => child.id !== cancelConnectAction.relation);
        this.updateModel(model);
    }

    updateGraph(graphAndLayout: { graph?: Graph; layout?: GraphLayout; fitToBounds: boolean }) {
        const { graph, layout, fitToBounds } = graphAndLayout;
        if (this.graph == undefined) {
            if (graph == undefined || layout == undefined) {
                throw new Error("Partial updates are not supported initially");
            }
        }
        if (graph != undefined) {
            this.graph = graph;
        }
        if (layout != undefined) {
            this.layout = layout;
        }
        this.rebuildRoot(fitToBounds);
    }

    /** The relation follows the mouse until the button is released, or ends where the user taps next */
    async startRelation(start: string) {
        this.connectingChanged(true);
        const relation: Relation = {
            type: "relation",
            id: `temp-relation-${start}`,
            start,
            points: [],
            style: {
                marker: "ARROW"
            },
            children: [],
            contextMenuData: null
        };
        const model = this.model as Root;
        model.children = [...model.children, relation];
        model.targetBounds = undefined;
        await this.updateModel(model);
        const connectAction: ConnectAction = {
            kind: ConnectAction.KIND,
            relation: relation.id,
            start
        };
        await this.actionDispatcher.dispatch(connectAction);
        const deselectAction: SelectAction = {
            kind: SelectAction.KIND,
            selectedElementsIDs: [],
            deselectedElementsIDs: [start]
        };
        await this.actionDispatcher.dispatch(deselectAction);
    }

    /**
     * Moves the diagram so that the elements are visible, and zooms out if necessary
     *
     * @param ids the components and interfaces, does nothing if there are none of them
     * @param area the part of the canvas where they should be, relative to the canvas
     * @param keepZoom only moves the diagram, and only if the center of the elements is not in the area
     */
    async reveal(ids: Iterable<string>, area: Bounds, keepZoom = false): Promise<void> {
        const idSet = new Set(ids);
        const components = (this.model as Root).children.filter(Component.is);
        const bounds = this.computeCenterBounds(components, (element) => idSet.has(element.id));
        if (bounds == undefined || area.width <= 0 || area.height <= 0) {
            return;
        }
        // space for the elements themselves, as the bounds are the ones of their centers
        const offset = 110;
        const viewport = await this.getViewport();
        const target = Bounds.center(bounds);
        if (keepZoom) {
            const { scroll, zoom } = viewport;
            const current = { x: (target.x - scroll.x) * zoom, y: (target.y - scroll.y) * zoom };
            if (Bounds.includes(area, current)) {
                return;
            }
        }
        const fittingZoom = Math.min(
            1,
            area.width / (bounds.width + 2 * offset),
            area.height / (bounds.height + 2 * offset)
        );
        const zoom = keepZoom ? viewport.zoom : fittingZoom;
        const center = Bounds.center(area);
        const scroll = { x: target.x - center.x / zoom, y: target.y - center.y / zoom };
        await this.actionDispatcher.dispatch(
            SetViewportAction.create(this.model.id, { scroll, zoom }, { animate: true })
        );
    }

    private async handleSelectionChangedAction() {
        this.selectedElements = this.toSelectedElements(Array.from(await this.getSelection()));
        this.handleSelectionChanged(this.selectedElements);
    }

    /** Elements that are selected can be gone in the new model, or have other context menu data */
    private refreshSelection(root: Root) {
        const elements = new Map<string, Element>();
        const collect = (element: Element) => {
            elements.set(element.id, element);
            element.children.forEach(collect);
        };
        root.children.forEach(collect);
        const selectedElements = this.toSelectedElements(
            this.selectedElements.map(({ id }) => elements.get(id)).filter((element) => element != undefined)
        );
        if (JSON.stringify(selectedElements) != JSON.stringify(this.selectedElements)) {
            this.selectedElements = selectedElements;
            this.handleSelectionChanged(selectedElements);
        }
    }

    private toSelectedElements(selection: SModelElement[]): SelectedElement<any>[] {
        return [
            ...selection
                .filter((element) => "contextMenuData" in element && element.contextMenuData != undefined)
                .map((element) => ({
                    id: element.id,
                    contextMenu: {
                        containerId: `${this.viewerOptions.baseDiv}_${element.id}-context-menu`,
                        data: (element as SSelectable).contextMenuData
                    }
                })),
            ...selection
                .filter((element) => element.type === IssueType.TYPE)
                .map((element) => ({
                    id: element.id
                }))
        ];
    }

    private rebuildRoot(fitToBounds: boolean) {
        if (this.graph == undefined || this.layout == undefined) {
            throw new Error("Graph and layout must be set");
        }
        const root = this.createRoot(this.graph, this.layout, fitToBounds);
        this.updateModel(root);
        this.refreshSelection(root);
    }

    private createRoot(graph: Graph, layout: GraphLayout, fitToBounds: boolean): Root {
        const components = graph.components.map((component) => this.createComponent(component, layout));
        const relations = graph.relations.map((relation) => this.createRelation(relation, layout));
        const issueTypeLookup = this.extractIssueTypeLookup(graph);
        const issueRelations = graph.issueRelations
            .map((issueRelation) => this.createIssueRelation(issueRelation, issueTypeLookup))
            .filter((r) => r != undefined) as IssueRelation[];
        const contextMenus = [
            ...graph.components.flatMap((component) => [
                this.createContextMenu(component),
                ...component.interfaces.map((i) => this.createContextMenu(i))
            ]),
            ...graph.relations.map((relation) => this.createContextMenu(relation))
        ];
        let targetBounds: Bounds | undefined;
        if (fitToBounds) {
            const centerBounds = this.computeCenterBounds(components) ?? { x: 0, y: 0, width: 0, height: 0 };
            // for now this is a good enough estimate
            const offset = 200;
            targetBounds = {
                x: centerBounds.x - offset,
                y: centerBounds.y - offset,
                width: centerBounds.width + 2 * offset,
                height: centerBounds.height + 2 * offset
            };
        }
        return {
            type: "root",
            id: "root",
            children: [...issueRelations, ...relations, ...components, ...contextMenus],
            targetBounds
        };
    }

    /** The bounds of the centers of the components and interfaces, undefined if there are none */
    private computeCenterBounds(
        components: Component[],
        isIncluded: (element: Element) => boolean = () => true
    ): Bounds | undefined {
        const points = components.flatMap((component) => [
            ...(isIncluded(component) ? [{ x: component.x, y: component.y }] : []),
            ...component.children
                .filter(Interface.is)
                .filter(isIncluded)
                .map((child) => ({ x: component.x + child.x, y: component.y + child.y }))
        ]);
        if (points.length === 0) {
            return undefined;
        }
        const xs = points.map(({ x }) => x);
        const ys = points.map(({ y }) => y);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
    }

    private createComponent(component: ComponentVersion, layout: GraphLayout): Component {
        const pos = this.extractComponentLayout(component.id, layout).pos;
        const children: Element[] = component.interfaces.map((i) => this.createInterface(i, layout));
        if (component.version != undefined) {
            children.push(this.createChip(component.version, component.id));
        }
        children.push(...component.issueTypes.map((issueType) => this.createIssueType(issueType)));
        children.push(this.createNameLabel(component.name, component.id));
        return {
            type: "component",
            id: component.id,
            style: component.style,
            highlight: component.highlight,
            x: pos.x,
            y: pos.y,
            contextMenuData: component.contextMenu,
            children
        };
    }

    private createInterface(gropiusInterface: GropiusInterface, layout: GraphLayout): Interface {
        const pos = this.extractInterfaceLayout(gropiusInterface.id, layout).pos;
        const children: Element[] = [];
        if (gropiusInterface.version != undefined) {
            children.push(this.createChip(gropiusInterface.version, gropiusInterface.id));
        }
        children.push(...gropiusInterface.issueTypes.map((issueType) => this.createIssueType(issueType)));
        children.push(this.createNameLabel(gropiusInterface.name, gropiusInterface.id, true));
        return {
            type: "interface",
            id: gropiusInterface.id,
            style: gropiusInterface.style,
            highlight: gropiusInterface.highlight,
            x: pos.x,
            y: pos.y,
            contextMenuData: gropiusInterface.contextMenu,
            children
        };
    }

    private createRelation(relation: GropiusRelation, layout: GraphLayout): Relation {
        const relationLayout = this.extractRelationLayout(relation.id, layout);
        const children: Element[] = [];
        children.push(this.createNameLabel(relation.name, relation.id));
        return {
            type: "relation",
            id: relation.id,
            style: relation.style,
            highlight: relation.highlight,
            start: relation.start,
            end: relation.end,
            points: relationLayout.points,
            contextMenuData: relation.contextMenu,
            children
        };
    }

    private createContextMenu(selectable: GropiusSelectable): ContextMenu {
        return {
            type: "contextMenu",
            id: `${selectable.id}-context-menu`,
            targetId: selectable.id,
            children: []
        };
    }

    private extractIssueTypeLookup(graph: Graph): Map<string, [string, number]> {
        const result = new Map<string, [string, number]>();
        for (const component of graph.components) {
            for (const affectedByIssue of [component, ...component.interfaces]) {
                affectedByIssue.issueTypes.forEach((issueType, index) => {
                    result.set(issueType.id, [affectedByIssue.id, index]);
                });
            }
        }
        return result;
    }

    private createIssueRelation(
        relation: GropiusIssueRelation,
        issueTypeLookup: Map<string, [string, number]>
    ): IssueRelation | undefined {
        const start = issueTypeLookup.get(relation.start);
        const end = issueTypeLookup.get(relation.end);
        if (start == undefined || end == undefined || start[0] === end[0]) {
            return undefined;
        }
        return {
            type: "issueRelation",
            id: `${relation.start}-${relation.end}`,
            start: start[0],
            end: end[0],
            startIndex: start[1],
            endIndex: end[1],
            startType: relation.start,
            endType: relation.end,
            count: relation.count,
            children: []
        };
    }

    private createNameLabel(name: string, parentId: string, withBackground: boolean = false): Label {
        return {
            type: "label",
            id: `${parentId}-name`,
            text: name,
            withBackground,
            children: []
        };
    }

    private createChip(version: string, parentId: string): Chip {
        return {
            type: "chip",
            id: `${parentId}-version`,
            text: `v${version}`,
            children: []
        };
    }

    private createIssueType(type: GropiusIssueType): IssueType {
        const countChip: Chip = {
            type: Chip.TYPE,
            id: `${type.id}-count`,
            text: `${type.count}`,
            children: []
        };
        return {
            type: IssueType.TYPE,
            id: type.id,
            iconPath: type.iconPath,
            isOpen: type.isOpen,
            children: [countChip]
        };
    }

    private extractComponentLayout(id: string, layout: GraphLayout) {
        const componentLayout = layout[id];
        if (componentLayout != undefined && "pos" in componentLayout) {
            return { pos: { x: roundToPrecision(componentLayout.pos.x), y: roundToPrecision(componentLayout.pos.y) } };
        } else {
            return { pos: { x: 0, y: 0 } };
        }
    }

    private extractInterfaceLayout(id: string, layout: GraphLayout) {
        const interfaceLayout = layout[id];
        if (interfaceLayout != undefined && "pos" in interfaceLayout) {
            return { pos: { x: roundToPrecision(interfaceLayout.pos.x), y: roundToPrecision(interfaceLayout.pos.y) } };
        } else {
            return { pos: { x: 0, y: 0 } };
        }
    }

    private extractRelationLayout(id: string, layout: GraphLayout) {
        const relationLayout = layout[id];
        if (relationLayout != undefined && "points" in relationLayout) {
            return {
                points: relationLayout.points.map((point) => ({
                    x: roundToPrecision(point.x),
                    y: roundToPrecision(point.y)
                }))
            };
        } else {
            return { points: [], segments: [SegmentLayout.HORIZONTAL_VERTICAL] };
        }
    }

    private updateLayoutPartially(partialLayout: GraphLayout) {
        this.updateLayoutRecursively(this.model, partialLayout);
        const model = this.model as Root;
        model.animated = false;
        model.targetBounds = undefined;
        this.updateModel(model);
    }

    private updateLayoutRecursively(element: SModelElement, partialLayout: GraphLayout) {
        const children = element.children;
        if (element.id in partialLayout) {
            const layout = partialLayout[element.id];
            if (element.type === Component.TYPE || element.type === Interface.TYPE) {
                const component = element as Component | Interface;
                const typedLayout = layout as ElementLayout;
                component.x = typedLayout.pos.x;
                component.y = typedLayout.pos.y;
            } else if (element.type === Relation.TYPE) {
                const relation = element as Relation;
                const typedLayout = layout as RelationLayout;
                relation.points = typedLayout.points;
            }
        }
        if (children != undefined) {
            for (const child of children) {
                this.updateLayoutRecursively(child, partialLayout);
            }
        }
    }
}

export interface SelectedElement<T> {
    id: string;
    contextMenu?: {
        containerId: string;
        data: T;
    };
}

export interface CreateRelationContext {
    start: string;
    end: string;
    cancel: () => void;
}
