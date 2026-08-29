import assert from "node:assert/strict";
import test from "node:test";

process.env.COINGLASS_API_KEY = "unit-test-key";

const { envSchema } = await import("../dist/lib/config.js");

test("env schema supplies HTTP defaults and keeps the API key required", () => {
	const parsed = envSchema.parse({
		COINGLASS_API_KEY: "test-key",
	});

	assert.equal(parsed.COINGLASS_API_BASE_URL, "https://open-api-v4.coinglass.com");
	assert.equal(parsed.COINGLASS_API_RATE_LIMIT, 250);
	assert.equal(parsed.MCP_TRANSPORT, "stdio");
	assert.equal(parsed.MCP_HTTP_ENDPOINT, "/mcp");
	assert.equal(parsed.MCP_STATELESS, false);
	assert.equal(parsed.HOST, "127.0.0.1");
	assert.equal(parsed.PORT, 3000);
});

test("env schema coerces string values used by .env files", () => {
	const parsed = envSchema.parse({
		COINGLASS_API_KEY: "test-key",
		COINGLASS_API_RATE_LIMIT: "500",
		MCP_TRANSPORT: "httpStream",
		MCP_HTTP_ENDPOINT: "mcp",
		MCP_STATELESS: "true",
		HOST: "0.0.0.0",
		PORT: "8080",
	});

	assert.equal(parsed.COINGLASS_API_RATE_LIMIT, 500);
	assert.equal(parsed.MCP_TRANSPORT, "httpStream");
	assert.equal(parsed.MCP_HTTP_ENDPOINT, "/mcp");
	assert.equal(parsed.MCP_STATELESS, true);
	assert.equal(parsed.HOST, "0.0.0.0");
	assert.equal(parsed.PORT, 8080);
});

test("env schema rejects an empty API key", () => {
	assert.throws(() =>
		envSchema.parse({
			COINGLASS_API_KEY: "",
		}),
	);
});
