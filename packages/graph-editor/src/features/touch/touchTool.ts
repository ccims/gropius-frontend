import { inject, injectable } from "inversify";
import type { VNode } from "snabbdom";
import {
    type IActionDispatcher,
    type IVNodePostprocessor,
    type Selectable,
    SModelElementImpl,
    TYPES,
    type ViewerOptions,
    findParentByFeature,
    isSelectable,
    limit,
    moveFeature,
    on
} from "sprotty";
import { Point, SetViewportAction, type Viewport } from "sprotty-protocol";
import { SRoot } from "../../smodel/sRoot.js";
import { ConnectMouseListener } from "../connect/connectMouseListener.js";

/** A finger that moves less than this (in px) is a tap */
const TAP_DISTANCE = 10;
/** Two taps within this time (in ms) are a double tap */
const DOUBLE_TAP_TIME = 350;

function touchDistance(first: Touch, second: Touch): number {
    return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
}

/** One finger, not known yet whether it is a tap */
interface PendingGesture {
    kind: "pending";
    target: Element;
    start: Point;
    viewport: Viewport;
}

/** One finger that moves the selected elements */
interface DragGesture {
    kind: "drag";
    target: Element;
}

/** One finger, or two fingers which also zoom */
interface ViewportGesture {
    kind: "viewport";
    /** Center of the fingers, relative to the canvas */
    start: Point;
    /** Distance of the fingers, 0 for one finger */
    distance: number;
    viewport: Viewport;
}

type Gesture = PendingGesture | DragGesture | ViewportGesture;

/**
 * Support for touch screens, as sprotty itself only handles the mouse: one finger pans, two fingers zoom, a tap
 * selects and a double tap navigates. An element is moved by dragging it after it was selected, so that panning does
 * not move elements by accident. Taps and drags are passed on as mouse events, all mouse listeners work unchanged.
 */
@injectable()
export class TouchTool implements IVNodePostprocessor {
    @inject(TYPES.IActionDispatcher) private actionDispatcher!: IActionDispatcher;
    @inject(TYPES.ViewerOptions) private viewerOptions!: ViewerOptions;
    @inject(ConnectMouseListener) private connectMouseListener!: ConnectMouseListener;

    private root?: SRoot;
    private gesture?: Gesture;
    private lastTap?: { element: SModelElementImpl; position: Touch; time: number };

    decorate(vnode: VNode, element: Readonly<SModelElementImpl>): VNode {
        if (element instanceof SRoot) {
            this.root = element;
            on(vnode, "touchstart", (event) => this.touchStart(event as TouchEvent));
            on(vnode, "touchmove", (event) => this.touchMove(event as TouchEvent));
            on(vnode, "touchend", (event) => this.touchEnd(event as TouchEvent, false));
            on(vnode, "touchcancel", (event) => this.touchEnd(event as TouchEvent, true));
        }
        return vnode;
    }

    postUpdate(): void {}

    private touchStart(event: TouchEvent): void {
        const target = event.target as Element;
        if (this.gesture == undefined && target.closest(".context-menu") != undefined) {
            // the buttons get the usual click
            return;
        }
        // otherwise the browser sends mouse events in addition
        event.preventDefault();
        if (event.touches.length == 1) {
            this.gesture = {
                kind: "pending",
                target,
                start: this.center(event),
                viewport: this.viewport()
            };
        } else {
            this.endDrag(event);
            this.startViewportGesture(event);
        }
    }

    private touchMove(event: TouchEvent): void {
        if (this.gesture == undefined) {
            return;
        }
        event.preventDefault();
        if (this.gesture.kind == "pending") {
            const { target, start, viewport } = this.gesture;
            if (Point.euclideanDistance(start, this.center(event)) < TAP_DISTANCE) {
                return;
            }
            if (this.canDrag(target)) {
                this.gesture = { kind: "drag", target };
                this.sendMouseEvent("mousedown", target, this.toClient(start), 1);
            } else {
                this.gesture = { kind: "viewport", start, distance: 0, viewport };
            }
        }
        if (this.gesture.kind == "drag") {
            this.sendMouseEvent("mousemove", this.gesture.target, event.touches[0], 1);
        } else if (this.gesture.kind == "viewport") {
            this.updateViewport(this.gesture, event);
        }
    }

    private touchEnd(event: TouchEvent, canceled: boolean): void {
        if (this.gesture == undefined) {
            return;
        }
        event.preventDefault();
        this.endDrag(event);
        if (this.gesture.kind == "pending" && !canceled) {
            this.tap(this.gesture.target, event.changedTouches[0]);
        }
        if (event.touches.length > 0) {
            this.startViewportGesture(event);
        } else {
            this.gesture = undefined;
        }
    }

    private tap(target: Element, position: Touch): void {
        if (this.connectMouseListener.isConnecting) {
            this.sendMouseEvent("mouseup", target, position, 0);
            return;
        }
        const now = Date.now();
        const element = this.findSelectable(target);
        const lastTap = this.lastTap;
        this.lastTap = undefined;
        // The DOM element is not the same one, as the first tap selects the element, which adds a shape on top of it. And
        // if the first tap opens a panel, the diagram moves, so that something else is below the finger
        if (
            lastTap != undefined &&
            now - lastTap.time < DOUBLE_TAP_TIME &&
            (lastTap.element.id == element?.id || touchDistance(lastTap.position, position) < TAP_DISTANCE)
        ) {
            const receiver = document.getElementById(this.domId(lastTap.element));
            this.sendMouseEvent("dblclick", receiver ?? target, position, 0);
            return;
        }
        if (element != undefined) {
            this.lastTap = { element, position, time: now };
        }
        this.sendMouseEvent("mousemove", target, position, 0);
        this.sendMouseEvent("mouseover", target, position, 0);
        this.sendMouseEvent("mousedown", target, position, 1);
        this.sendMouseEvent("mouseup", target, position, 0);
        // closes open menus
        this.sendMouseEvent("click", target, position, 0);
    }

    /** Whether the target belongs to an element that can be moved and is selected */
    private canDrag(target: Element): boolean {
        const element = this.findSelectable(target);
        return element != undefined && element.selected && element.hasFeature(moveFeature);
    }

    private domId(element: SModelElementImpl): string {
        return `${this.viewerOptions.baseDiv}_${element.id}`;
    }

    /** The element of the diagram which a tap on the target selects */
    private findSelectable(target: Element): (SModelElementImpl & Selectable) | undefined {
        const prefix = `${this.viewerOptions.baseDiv}_`;
        for (let element: Element | null = target; element != undefined; element = element.parentElement) {
            const model = element.id.startsWith(prefix)
                ? this.root!.index.getById(element.id.substring(prefix.length))
                : undefined;
            if (model != undefined) {
                return findParentByFeature(model, isSelectable);
            }
        }
        return undefined;
    }

    private endDrag(event: TouchEvent): void {
        if (this.gesture?.kind == "drag") {
            this.sendMouseEvent("mouseup", this.gesture.target, event.changedTouches[0], 0);
        }
    }

    private startViewportGesture(event: TouchEvent): void {
        this.gesture = {
            kind: "viewport",
            start: this.center(event),
            distance: this.distance(event),
            viewport: this.viewport()
        };
    }

    private updateViewport(gesture: ViewportGesture, event: TouchEvent): void {
        const { start, distance, viewport } = gesture;
        const factor = distance > 0 ? this.distance(event) / distance : 1;
        const zoom = limit(viewport.zoom * factor, this.viewerOptions.zoomLimits);
        const center = this.center(event);
        // the point of the diagram that was between the fingers stays there
        const scroll = {
            x: viewport.scroll.x + start.x / viewport.zoom - center.x / zoom,
            y: viewport.scroll.y + start.y / viewport.zoom - center.y / zoom
        };
        this.actionDispatcher.dispatch(SetViewportAction.create(this.root!.id, { scroll, zoom }, { animate: false }));
    }

    private viewport(): Viewport {
        return { scroll: { ...this.root!.scroll }, zoom: this.root!.zoom };
    }

    private canvas(): DOMRect {
        return document.getElementById(this.viewerOptions.baseDiv)!.getBoundingClientRect();
    }

    private toClient(point: Point): { clientX: number; clientY: number } {
        const { left, top } = this.canvas();
        return { clientX: point.x + left, clientY: point.y + top };
    }

    private center(event: TouchEvent): Point {
        const { left, top } = this.canvas();
        const touches = Array.from(event.touches).slice(0, 2);
        return {
            x: touches.reduce((sum, touch) => sum + touch.clientX, 0) / touches.length - left,
            y: touches.reduce((sum, touch) => sum + touch.clientY, 0) / touches.length - top
        };
    }

    private distance(event: TouchEvent): number {
        const [first, second] = Array.from(event.touches);
        return second != undefined ? touchDistance(first, second) : 0;
    }

    private sendMouseEvent(
        type: string,
        target: Element,
        { clientX, clientY }: { clientX: number; clientY: number },
        buttons: number
    ): void {
        // the element can be gone if the diagram changed in the meantime
        const receiver = target.isConnected ? target : document.elementFromPoint(clientX, clientY);
        receiver?.dispatchEvent(
            new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX, clientY, buttons })
        );
    }
}
