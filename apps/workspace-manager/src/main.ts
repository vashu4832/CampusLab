import { startWorker } from "@campuslab/worker-runtime";
import { startManager } from "./runner.js";
startWorker("workspace-manager");
await startManager(process.env);
