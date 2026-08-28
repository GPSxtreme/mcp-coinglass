import { FastMCP } from "fastmcp";
import { fundingRateTool } from "./tools/funding-rate.js";
import { hyperliquidWhaleAlertTool } from "./tools/hyperliquid-whale-alert.js";
import { hyperliquidWhalePositionTool } from "./tools/hyperliquid-whale-position.js";
import { liquidationsCoinTool } from "./tools/liquidations-coin.js";
import { liquidationsPairTool } from "./tools/liquidations-pair.js";
import { longShortRatioTool } from "./tools/long-short-ratio.js";
import { openInterestTool } from "./tools/open-interest.js";

export const coinglassTools = [
	openInterestTool,
	liquidationsPairTool,
	liquidationsCoinTool,
	longShortRatioTool,
	fundingRateTool,
	hyperliquidWhaleAlertTool,
	hyperliquidWhalePositionTool,
] as const;

export const coinglassToolNames = coinglassTools.map((tool) => tool.name);

export function createCoinglassServer() {
	const server = new FastMCP({
		name: "Coinglass MCP Server",
		version: "0.1.0",
		health: {
			enabled: true,
			message: "ok",
			path: "/health",
			status: 200,
		},
	});

	server.addTool(openInterestTool);
	server.addTool(liquidationsPairTool);
	server.addTool(liquidationsCoinTool);
	server.addTool(longShortRatioTool);
	server.addTool(fundingRateTool);
	server.addTool(hyperliquidWhaleAlertTool);
	server.addTool(hyperliquidWhalePositionTool);

	return server;
}
