import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(dirname, "..");
const tunnelScript = path.join(root, "scripts", "chatgpt-dev-tunnel.sh");
const composePath = path.join(root, "compose.yaml");
const packageJsonPath = path.join(root, "package.json");

test("ChatGPT tunnel helper has valid Bash syntax", () => {
	const result = spawnSync("bash", ["-n", tunnelScript], {
		encoding: "utf8",
	});

	assert.equal(result.status, 0, result.stderr);
});

test("package.json exposes the ChatGPT tunnel helper", async () => {
	const packageJson = JSON.parse(await readFile(packageJsonPath, "utf8"));

	assert.equal(
		packageJson.scripts["dev:chatgpt"],
		"bash scripts/chatgpt-dev-tunnel.sh",
	);
});

test("package.json exposes Docker local start scripts", async () => {
	const packageJson = JSON.parse(await readFile(packageJsonPath, "utf8"));

	assert.equal(packageJson.scripts["docker:build"], "docker compose build");
	assert.equal(
		packageJson.scripts["docker:start"],
		"docker compose up -d --build",
	);
	assert.equal(packageJson.scripts["docker:stop"], "docker compose down");
});

test("Docker Compose exposes the MCP server on localhost", async () => {
	const compose = await readFile(composePath, "utf8");

	assert.match(compose, /container_name: mcp-coinglass-local/);
	assert.match(compose, /HOST: 0\.0\.0\.0/);
	assert.match(compose, /127\.0\.0\.1:\$\{HOST_PORT:-3000\}:3000/);
	assert.match(compose, /http:\/\/127\.0\.0\.1:3000\/health/);
});
