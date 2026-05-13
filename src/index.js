import { createServer } from "./server/http-server.js";
import { loadRuntimeConfig } from "./config/runtime.js";
import { createLogger } from "./util/logger.js";

const logger = createLogger();
const config = loadRuntimeConfig(process.env);
const server = createServer({ config, logger });

server.listen(config.port, config.host, () => {
  logger.info("server.started", {
    host: config.host,
    port: config.port,
    mode: config.mode,
    agentMode: config.agentMode,
    toolCount: config.allowedTools.length,
  });
});
