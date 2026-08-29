import dotenv from "dotenv";
import z from "zod";

dotenv.config({ quiet: true });

const booleanFromEnv = z.preprocess((value) => {
	if (value === undefined || value === "") {
		return undefined;
	}

	if (typeof value === "string") {
		const normalized = value.trim().toLowerCase();

		if (["1", "true", "yes", "on"].includes(normalized)) {
			return true;
		}

		if (["0", "false", "no", "off"].includes(normalized)) {
			return false;
		}
	}

	return value;
}, z.boolean());

export const envSchema = z.object({
	COINGLASS_API_BASE_URL: z
		.string()
		.default("https://open-api-v4.coinglass.com"),
	COINGLASS_API_KEY: z.string().min(1),
	COINGLASS_API_RATE_LIMIT: z.coerce.number().int().positive().default(250),
	MCP_TRANSPORT: z.enum(["stdio", "httpStream"]).default("stdio"),
	MCP_HTTP_ENDPOINT: z
		.string()
		.min(1)
		.default("/mcp")
		.transform((endpoint) =>
			endpoint.startsWith("/") ? endpoint : `/${endpoint}`,
		),
	MCP_STATELESS: booleanFromEnv.default(false),
	HOST: z.string().min(1).default("127.0.0.1"),
	PORT: z.coerce.number().int().positive().default(3000),
});

export type Env = z.infer<typeof envSchema>;

export const env = envSchema.parse(process.env);
