import { ContainerModule } from "inversify";
import { TYPES } from "sprotty";
import { TouchTool } from "./touchTool.js";

export const touchModule = new ContainerModule((bind) => {
    bind(TouchTool).toSelf().inSingletonScope();
    bind(TYPES.IVNodePostprocessor).toService(TouchTool);
});
