import { startWorker } from "@campuslab/worker-runtime";
startWorker("evaluation-worker");
import { processEvaluations } from "./queue.js";
await processEvaluations(process.env);
