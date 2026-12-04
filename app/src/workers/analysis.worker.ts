import { createAnalysisProcessor } from "../lib/analysis-processor";
import type { AnalysisWorkerRequest, AnalysisWorkerReply } from "../lib/analysis-task";
import type { TaskRequest, TaskReply } from "../lib/worker-task";
const process = createAnalysisProcessor();
self.addEventListener("message", (event: MessageEvent<TaskRequest<AnalysisWorkerRequest>>) => {
  const { id, payload } = event.data;
  let reply: TaskReply<AnalysisWorkerReply>;
  try {
    reply = { id, result: "cell" in payload ? { distribution: process.sample(payload) } : process(payload) };
  } catch (error) { reply = { id, error: error instanceof Error ? error.message : String(error) }; }
  self.postMessage(reply);
});
