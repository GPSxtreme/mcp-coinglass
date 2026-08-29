import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import net from "node:net";
import path from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const entrypoint = path.join(dirname, "..", "dist", "index.js");

async function getOpenPort() {
	const server = net.createServer();
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	await new Promise((resolve, reject) =>
		server.close((error) => (error ? reject(error) : resolve())),
	);

	if (!address || typeof address === "string") {
		throw new Error("Could not allocate test port");
	}

	return address.port;
}

async function waitForHealth(port) {
	const url = `http://127.0.0.1:${port}/health`;
	const deadline = Date.now() + 5000;
	let lastError;

	while (Date.now() < deadline) {
		try {
			const response = await fetch(url);
			const body = await response.text();

			if (response.ok && body === "ok") {
				return;
			}
		} catch (error) {
			lastError = error;
		}

		await delay(100);
	}

	throw lastError ?? new Error(`Timed out waiting for ${url}`);
}

async function waitForOutput(readOutput, predicate) {
	const deadline = Date.now() + 5000;

	while (Date.now() < deadline) {
		const output = readOutput();

		if (predicate(output)) {
			return output;
		}

		await delay(100);
	}

	throw new Error("Timed out waiting for server output");
}

async function stopProcess(child) {
	if (child.exitCode !== null || child.signalCode !== null) {
		return;
	}

	child.kill("SIGTERM");
	await Promise.race([once(child, "exit"), delay(3000)]);

	if (child.exitCode === null && child.signalCode === null) {
		child.kill("SIGKILL");
		await once(child, "exit");
	}
}

function startServer(extraEnv) {
	const child = spawn(process.execPath, [entrypoint], {
		env: {
			...process.env,
			COINGLASS_API_KEY: "unit-test-key",
			...extraEnv,
		},
		stdio: ["pipe", "pipe", "pipe"],
	});

	let stdout = "";
	let stderr = "";

	child.stdout.setEncoding("utf8");
	child.stderr.setEncoding("utf8");
	child.stdout.on("data", (chunk) => {
		stdout += chunk;
	});
	child.stderr.on("data", (chunk) => {
		stderr += chunk;
	});

	return {
		child,
		output() {
			return { stdout, stderr };
		},
	};
}

test("stdio mode keeps startup logs off stdout", async () => {
	const { child, output } = startServer({
		MCP_TRANSPORT: "stdio",
	});

	await waitForOutput(output, ({ stderr }) =>
		stderr.includes("Initializing Coinglass MCP Server"),
	);
	await stopProcess(child);

	const { stdout, stderr } = output();

	assert.equal(stdout, "");
	assert.match(stderr, /Initializing Coinglass MCP Server/);
});

test("HTTP stream mode exposes the health endpoint", async () => {
	const port = await getOpenPort();
	const { child, output } = startServer({
		HOST: "127.0.0.1",
		MCP_TRANSPORT: "httpStream",
		PORT: String(port),
	});

	try {
		await waitForHealth(port);
		const { stderr } = output();

		assert.match(stderr, new RegExp(`:${port}/mcp`));
	} finally {
		await stopProcess(child);
	}
});
