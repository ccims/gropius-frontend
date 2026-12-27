/**
 * main.ts
 *
 * Bootstraps Vuetify and other plugins then mounts the App`
 */

// Components
import "unfonts.css";
import App from "./App.vue";
import "@/components/dialog/dialog.scss";
import "@/components/input/input.scss";

// Composables
import { createApp } from "vue";
import { trackVisualViewport } from "@/util/visualViewport";

// Plugins
import { registerPlugins } from "@/plugins";

const app = createApp(App);

registerPlugins(app);

trackVisualViewport();
app.mount("#app");
