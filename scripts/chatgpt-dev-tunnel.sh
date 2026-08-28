#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

TOOLS_DIR="${TOOLS_DIR:-$ROOT/.tools}"
BIN_DIR="$TOOLS_DIR/bin"
PNPM_STORE_DIR="${PNPM_STORE_DIR:-$ROOT/.pnpm-store}"
SERVER_LOG="$(mktemp -t mcp-coinglass-server.XXXXXX.log)"
TUNNEL_LOG="$(mktemp -t mcp-coinglass-tunnel.XXXXXX.log)"
SERVER_PID=""
TUNNEL_PID=""
STARTED_SERVER=0

cleanup() {
	local exit_code=$?

	if [[ -n "$TUNNEL_PID" ]] && kill -0 "$TUNNEL_PID" 2>/dev/null; then
		kill "$TUNNEL_PID" 2>/dev/null || true
		wait "$TUNNEL_PID" 2>/dev/null || true
	fi

	if [[ "$STARTED_SERVER" == "1" && -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
		kill "$SERVER_PID" 2>/dev/null || true
		wait "$SERVER_PID" 2>/dev/null || true
	fi

	if [[ "$exit_code" != "0" ]]; then
		echo
		echo "Server log: $SERVER_LOG"
		echo "Tunnel log: $TUNNEL_LOG"
	fi

	exit "$exit_code"
}

trap cleanup EXIT INT TERM

log() {
	echo "==> $*" >&2
}

fail() {
	echo "Error: $*" >&2
	exit 1
}

have_cmd() {
	command -v "$1" >/dev/null 2>&1
}

require_cmd() {
	have_cmd "$1" || fail "$1 is required but was not found in PATH"
}

load_env() {
	local shell_coinglass_api_key="${COINGLASS_API_KEY:-}"

	if [[ -f "$ROOT/.env" ]]; then
		set -a
		# shellcheck disable=SC1091
		source "$ROOT/.env"
		set +a
	else
		log "No .env found; using environment variables from this shell."
	fi

	if [[ -n "$shell_coinglass_api_key" ]]; then
		COINGLASS_API_KEY="$shell_coinglass_api_key"
	fi

	COINGLASS_API_KEY="${COINGLASS_API_KEY:-}"
}

normalize_runtime_env() {
	MCP_HTTP_ENDPOINT="${MCP_HTTP_ENDPOINT:-/mcp}"
	if [[ "$MCP_HTTP_ENDPOINT" != /* ]]; then
		MCP_HTTP_ENDPOINT="/$MCP_HTTP_ENDPOINT"
	fi

	HOST="${HOST:-127.0.0.1}"
	PORT="${PORT:-3000}"

	export MCP_HTTP_ENDPOINT HOST PORT
}

prompt_for_api_key_if_needed() {
	if [[ "${ALLOW_PLACEHOLDER_API_KEY:-0}" == "1" ]]; then
		export COINGLASS_API_KEY
		return
	fi

	case "$COINGLASS_API_KEY" in
		"" | "your_api_key_here" | "unit-test-key")
			if [[ -t 0 ]]; then
				echo "COINGLASS_API_KEY is missing or still a placeholder."
				read -r -s -p "Enter your CoinGlass API key for this run: " COINGLASS_API_KEY
				echo
			fi
			;;
	esac

	case "$COINGLASS_API_KEY" in
		"" | "your_api_key_here" | "unit-test-key")
			fail "Set COINGLASS_API_KEY in $ROOT/.env, then rerun pnpm run dev:chatgpt"
			;;
	esac

	export COINGLASS_API_KEY
}

ensure_pnpm() {
	if have_cmd pnpm; then
		return
	fi

	if have_cmd corepack; then
		log "pnpm was not found; enabling it with corepack."
		corepack enable
		corepack prepare pnpm@11.19.0 --activate
	fi

	require_cmd pnpm
}

install_and_build() {
	export XDG_DATA_HOME="${XDG_DATA_HOME:-$ROOT/.xdg-data}"
	export XDG_CACHE_HOME="${XDG_CACHE_HOME:-$ROOT/.xdg-cache}"
	mkdir -p "$XDG_DATA_HOME" "$XDG_CACHE_HOME" "$PNPM_STORE_DIR"

	log "Installing dependencies."
	pnpm install --frozen-lockfile --store-dir "$PNPM_STORE_DIR"

	log "Building the MCP server."
	pnpm run build
}

health_url() {
	echo "http://127.0.0.1:$PORT/health"
}

local_mcp_url() {
	echo "http://127.0.0.1:$PORT$MCP_HTTP_ENDPOINT"
}

http_get() {
	local url="$1"

	if have_cmd curl; then
		curl -fsS --max-time 2 "$url"
	else
		node -e "fetch(process.argv[1]).then(async (r) => { process.stdout.write(await r.text()); process.exit(r.ok ? 0 : 1); }).catch(() => process.exit(1));" "$url"
	fi
}

wait_for_health() {
	local timeout_seconds="${1:-20}"
	local deadline=$((SECONDS + timeout_seconds))

	while (( SECONDS < deadline )); do
		if [[ "$(http_get "$(health_url)" 2>/dev/null || true)" == "ok" ]]; then
			return 0
		fi
		sleep 0.5
	done

	return 1
}

start_server() {
	if wait_for_health 1; then
		log "Using existing MCP server at $(local_mcp_url)."
		return
	fi

	log "Starting MCP server at $(local_mcp_url)."
	MCP_TRANSPORT=httpStream \
		MCP_HTTP_ENDPOINT="$MCP_HTTP_ENDPOINT" \
		HOST="$HOST" \
		PORT="$PORT" \
		node dist/index.js >"$SERVER_LOG" 2>&1 &
	SERVER_PID=$!
	STARTED_SERVER=1

	wait_for_health 20 || {
		tail -n 80 "$SERVER_LOG" >&2 || true
		fail "MCP server did not become healthy at $(health_url)"
	}
}

cloudflared_download_url() {
	local os
	local arch

	os="$(uname -s | tr '[:upper:]' '[:lower:]')"
	arch="$(uname -m)"

	case "$os/$arch" in
		linux/x86_64 | linux/amd64)
			echo "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
			;;
		linux/aarch64 | linux/arm64)
			echo "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64"
			;;
		*)
			fail "Automatic cloudflared download is supported on Linux amd64/arm64 only. Install cloudflared or ngrok manually and rerun."
			;;
	esac
}

ensure_cloudflared() {
	if have_cmd cloudflared; then
		command -v cloudflared
		return
	fi

	local bin="$BIN_DIR/cloudflared"
	if [[ -x "$bin" ]]; then
		echo "$bin"
		return
	fi

	mkdir -p "$BIN_DIR"
	local url
	url="$(cloudflared_download_url)"
	log "Downloading cloudflared to $bin."

	if have_cmd curl; then
		curl -fL "$url" -o "$bin"
	elif have_cmd wget; then
		wget -O "$bin" "$url"
	else
		fail "curl or wget is required to download cloudflared"
	fi

	chmod +x "$bin"
	echo "$bin"
}

start_cloudflared_tunnel() {
	local cloudflared_bin
	cloudflared_bin="$(ensure_cloudflared)"

	log "Starting Cloudflare quick tunnel to $(local_mcp_url)."
	"$cloudflared_bin" tunnel --url "http://127.0.0.1:$PORT" --no-autoupdate >"$TUNNEL_LOG" 2>&1 &
	TUNNEL_PID=$!
}

extract_cloudflared_url() {
	grep -Eo 'https://[-a-zA-Z0-9.]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -n 1 || true
}

start_ngrok_tunnel() {
	require_cmd ngrok

	log "Starting ngrok tunnel to $(local_mcp_url)."
	ngrok http "$PORT" --log=stdout >"$TUNNEL_LOG" 2>&1 &
	TUNNEL_PID=$!
}

extract_ngrok_url() {
	grep -Eo 'https://[-a-zA-Z0-9.]+\.ngrok[-a-zA-Z0-9.]*\.(app|io|dev)' "$TUNNEL_LOG" | head -n 1 || true
}

start_tunnel() {
	local provider="${TUNNEL_PROVIDER:-cloudflared}"

	case "$provider" in
		cloudflared)
			start_cloudflared_tunnel
			;;
		ngrok)
			start_ngrok_tunnel
			;;
		*)
			fail "Unsupported TUNNEL_PROVIDER=$provider. Use cloudflared or ngrok."
			;;
	esac
}

extract_public_base_url() {
	local provider="${TUNNEL_PROVIDER:-cloudflared}"

	case "$provider" in
		cloudflared)
			extract_cloudflared_url
			;;
		ngrok)
			extract_ngrok_url
			;;
	esac
}

wait_for_tunnel_url() {
	local deadline=$((SECONDS + 45))
	local url=""

	while (( SECONDS < deadline )); do
		if [[ -n "$TUNNEL_PID" ]] && ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
			tail -n 120 "$TUNNEL_LOG" >&2 || true
			fail "Tunnel process exited before producing a public URL"
		fi

		url="$(extract_public_base_url)"
		if [[ -n "$url" ]]; then
			echo "$url"
			return
		fi

		sleep 0.5
	done

	tail -n 120 "$TUNNEL_LOG" >&2 || true
	fail "Timed out waiting for tunnel URL"
}

print_handoff() {
	local public_base_url="$1"
	local public_mcp_url="${public_base_url}${MCP_HTTP_ENDPOINT}"

	echo
	echo "Local MCP endpoint:"
	echo "  $(local_mcp_url)"
	echo
	echo "Public ChatGPT developer-mode MCP endpoint:"
	echo "  $public_mcp_url"
	echo
	echo "Open ChatGPT Plugins and add a new MCP server:"
	echo "  https://chatgpt.com/plugins"
	echo
	echo "Use:"
	echo "  Name: CoinGlass MCP"
	echo "  Description: CoinGlass market data tools"
	echo "  URL: $public_mcp_url"
	echo
	echo "Keep this terminal open while testing. Press Ctrl+C to stop the tunnel and server."
	echo
}

monitor_processes() {
	while true; do
		if [[ "$STARTED_SERVER" == "1" && -n "$SERVER_PID" ]] && ! kill -0 "$SERVER_PID" 2>/dev/null; then
			tail -n 120 "$SERVER_LOG" >&2 || true
			fail "MCP server stopped unexpectedly"
		fi

		if [[ -n "$TUNNEL_PID" ]] && ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
			tail -n 120 "$TUNNEL_LOG" >&2 || true
			fail "Tunnel stopped unexpectedly"
		fi

		sleep 2
	done
}

main() {
	load_env
	normalize_runtime_env
	prompt_for_api_key_if_needed
	require_cmd node
	ensure_pnpm
	install_and_build
	start_server
	start_tunnel

	local public_base_url
	public_base_url="$(wait_for_tunnel_url)"
	print_handoff "$public_base_url"
	monitor_processes
}

main "$@"
