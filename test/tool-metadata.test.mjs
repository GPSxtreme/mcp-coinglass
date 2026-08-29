import assert from "node:assert/strict";
import test from "node:test";

process.env.COINGLASS_API_KEY = "unit-test-key";

const { coinglassToolNames, coinglassTools, createCoinglassServer } =
	await import("../dist/server.js");

test("server can be created without starting a transport", () => {
	const server = createCoinglassServer();

	assert.ok(server);
});

test("all expected CoinGlass tools are registered in metadata", () => {
	assert.deepEqual(coinglassToolNames, [
		"COINGLASS_OPEN_INTEREST",
		"COINGLASS_LIQUIDATIONS_PAIR",
		"COINGLASS_LIQUIDATIONS_COIN",
		"COINGLASS_LONG_SHORT_RATIO",
		"COINGLASS_FUNDING_RATE",
		"COINGLASS_HYPERLIQUID_WHALE_ALERT",
		"COINGLASS_HYPERLIQUID_WHALE_POSITION",
	]);
});

test("all tools expose ChatGPT-friendly schemas and read-only annotations", () => {
	for (const tool of coinglassTools) {
		assert.equal(typeof tool.name, "string");
		assert.ok(tool.name.length > 0);
		assert.equal(typeof tool.description, "string");
		assert.ok(tool.description.length > 0);
		assert.ok(tool.parameters);

		assert.equal(typeof tool.annotations.title, "string");
		assert.ok(tool.annotations.title.length > 0);
		assert.equal(tool.annotations.readOnlyHint, true);
		assert.equal(tool.annotations.destructiveHint, false);
		assert.equal(tool.annotations.openWorldHint, true);
	}
});
