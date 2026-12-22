# Configure an MCP client

HCC-Data serves anonymous, read-only MCP over Streamable HTTP. Native clients on the same machine can connect to `http://localhost:3000/mcp` after you [start the workspace](getting-started.md). For hosted clients, use the reachable HTTPS address supplied by the deployment operator, including the `/mcp` path.

## ChatGPT and Claude

- **ChatGPT.** Create a custom MCP plugin in a workspace that supports custom plugins. Enter the deployed HTTPS MCP URL, choose **No authentication**, then install the plugin in that workspace. [OpenAI custom MCP setup](https://developers.openai.com/api/docs/guides/custom-mcp-server)
- **Claude.** Open the connectors page, add a custom connector with the deployed HTTPS MCP URL, and select **No sign-in**. Team and Enterprise users may need a workspace owner to add the connector first. [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)

## Codex and Claude Code

Run the command for your local client. Substitute the deployed HTTPS URL when the client runs on another machine.

```sh
codex mcp add hcc-data --url http://localhost:3000/mcp
claude mcp add --transport http hcc-data http://localhost:3000/mcp
```

[Codex MCP configuration](https://developers.openai.com/codex/mcp) · [Claude Code MCP configuration](https://code.claude.com/docs/en/mcp)

## Cursor

Add the entry to `.cursor/mcp.json` and enable it in your MCP settings. Cloud sessions need a URL reachable from the hosted client. [Cursor MCP configuration](https://cursor.com/guides/coding-agent-mcp)

```json
{
  "mcpServers": {
    "hcc-data": {
      "url": "http://localhost:3000/mcp"
    }
  }
}
```

## VS Code

Add the entry to `.vscode/mcp.json`, then start the server entry from the MCP server list. [VS Code MCP configuration](https://code.visualstudio.com/docs/agent-customization/mcp-servers)

```json
{
  "servers": {
    "hcc-data": {
      "type": "http",
      "url": "http://localhost:3000/mcp"
    }
  }
}
```

## OpenCode

Add the entry to `opencode.jsonc`. The `legacy` setting selects the protocol family negotiated by this server, which uses Streamable HTTP for the URL. [OpenCode MCP configuration](https://opencode.ai/docs/mcp-servers/#protocol-version)

```json
{
  "mcp": {
    "servers": {
      "hcc-data": {
        "type": "remote",
        "url": "http://localhost:3000/mcp",
        "protocol": "legacy"
      }
    }
  }
}
```

## Local stdio

For clients that launch a local subprocess, use this server entry inside the client's stdio configuration. Replace the script path with the absolute path to the checkout. On Windows, use forward slashes in that path or escape each backslash in JSON. Keep the local REST server running.

```json
{
  "command": "bun",
  "args": ["/path/to/hcc-data/apps/cli/index.ts", "mcp"],
  "env": { "HCC_DATA_ORIGIN": "http://localhost:3000" }
}
```

After connecting, call `get_data_freshness` with `{"dataset":"cycling-count"}`. The official TypeScript MCP client has exercised HTTP and stdio locally. Each vendor configuration follows its published setup guidance. [Interoperability evidence](integration.md)
