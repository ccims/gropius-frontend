/**
 * main.ts
 *
 * Bootstraps Vuetify and other plugins then mounts the App`
 */

// Components
import "unfonts.css";
import "@/styles/mobile.scss";
import "@/styles/alert.scss";
import "@/styles/expansion.scss";
import App from "./App.vue";
import "@/components/dialog/dialog.scss";
import "@/components/input/input.scss";

// Composables
import { createApp } from "vue";

// Plugins
import { registerPlugins } from "@/plugins";

// Utilities
import { keepFocusedInputVisible } from "@/util/focusedInput";
import { enableTouchMenus } from "@/util/touchMenus";
import { enableTouchTooltips } from "@/util/touchTooltips";
import { trackVisualViewport } from "@/util/visualViewport";

const app = createApp(App);

registerPlugins(app);
enableTouchTooltips();
enableTouchMenus();
trackVisualViewport();
keepFocusedInputVisible();

app.mount("#app");
