/**
 * main.ts
 *
 * Bootstraps Vuetify and other plugins then mounts the App`
 */

// Components
import "unfonts.css";
import "@/styles/mobile.scss";
import App from "./App.vue";
import "@/components/dialog/dialog.scss";
import "@/components/input/input.scss";

// Composables
import { createApp } from "vue";
import { trackVisualViewport } from "@/util/visualViewport";

// Plugins
import { registerPlugins } from "@/plugins";

// Utilities
import { enableTouchTooltips } from "@/util/touchTooltips";

const app = createApp(App);

registerPlugins(app);
enableTouchTooltips();

trackVisualViewport();
app.mount("#app");
