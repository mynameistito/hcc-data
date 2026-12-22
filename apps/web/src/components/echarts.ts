import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { use as registerComponents } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";

registerComponents([
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  CanvasRenderer,
]);

export { init } from "echarts/core";
