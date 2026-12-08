// Model-facing recall tool definition, built without importing host code:
// the shape matches ToolDefinition (name/description/parameters/output/execute).
//
// The tool is read-only, scoped to the current session, and size-capped.

export function createRecallTool(options) {
  const ledger = options.ledger;
  const maxChars = options.maxChars ?? 20000;
  if (!ledger || typeof ledger.get !== "function") throw new Error("createRecallTool requires a ledger");

  return {
    name: "ctx_recall",
    description:
      "Retrieve content that ctx-kernel removed from the context earlier. The content was removed because it was proven redundant or stale; it may be outdated. Use the recall id shown in a [not retained] tool-result note.",
    // Mirrors the shape defineTool compiles: implicit object root with only
    // properties/required. Extra keywords risk rejection by the host validator.
    parameters: {
      type: "object",
      properties: {
        recall_id: { type: "string" },
      },
      required: ["recall_id"],
    },
    output: {
      schema: { type: "string" },
      render(args, value) {
        return [{ type: "text", text: value }];
      },
    },
    async execute(args, exec) {
      const id = args?.recall_id;
      if (typeof id !== "string" || id.length === 0) {
        throw new Error("recall_id must be a non-empty string");
      }
      const entry = ledger.get(id);
      if (!entry) {
        throw new Error("unknown recall id: " + id);
      }
      const sessionId = exec?.agent?.session?.id;
      if (entry.scope && sessionId && entry.scope !== sessionId) {
        throw new Error("recall id belongs to a different session");
      }
      const text = typeof entry.text === "string" ? entry.text : "";
      if (text.length > maxChars) {
        return text.slice(0, maxChars) + "\n…[truncated by ctx-kernel]";
      }
      return text;
    },
  };
}
