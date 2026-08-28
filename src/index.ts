#!/usr/bin/env node
import { env } from "./lib/config.js";
import { coinglassToolNames, createCoinglassServer } from "./server.js";

function resolveTransport() {
	if (
		process.argv.includes("--http") ||
		process.argv.includes("--http-stream")
	) {
		return "httpStream";
	}

	if (process.argv.includes("--stdio")) {
		return "stdio";
	}

	return env.MCP_TRANSPORT;
}

async function main() {
	console.error("Initializing Coinglass MCP Server...");

	const server = createCoinglassServer();
	const transportType = resolveTransport();

	try {
		if (transportType === "httpStream") {
			await server.start({
				transportType: "httpStream",
				httpStream: {
					host: env.HOST,
					port: env.PORT,
					endpoint: env.MCP_HTTP_ENDPOINT as `/${string}`,
					stateless: env.MCP_STATELESS,
				},
			});
			console.error(
				`Coinglass MCP Server started over HTTP stream at http://${env.HOST}:${env.PORT}${env.MCP_HTTP_ENDPOINT}.`,
			);
		} else {
			await server.start({
				transportType: "stdio",
			});
			console.error("Coinglass MCP Server started successfully over stdio.");
			console.error("You can now connect to it using an MCP client.");
		}

		console.error(`Tools: ${coinglassToolNames.join(", ")}`);
	} catch (error) {
		console.error("Failed to start Coinglass MCP Server:", error);
		process.exit(1);
	}
}

main().catch((error) => {
	console.error(
		"An unexpected error occurred in the Coinglass MCP Server:",
		error,
	);
	process.exit(1);
});
