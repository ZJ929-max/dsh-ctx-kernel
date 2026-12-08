// Render an audit trail as Markdown. Presentation only: every number comes from
// buildAuditTrail; no removed text is included.

export function renderTrailMarkdown(trail, options = {}) {
  const title = options.title ?? "ctx-kernel 审计流水";
  const lines = ["# " + title, ""];
  if (trail.length === 0) {
    lines.push("_没有记录。_", "");
    return lines.join("\n");
  }
  lines.push("| 会话 | passes | applied | freedBytes | recalls | missing |", "|---|---|---|---|---|---|");
  for (const session of trail) {
    lines.push("| " + session.sessionId + " | " + session.passes + " | " + session.applied + " | " + session.freedBytes + " | " + session.recalls + " | " + session.missing + " |");
  }
  lines.push("");
  for (const session of trail) {
    lines.push("## " + session.sessionId, "");
    lines.push("| 时间 | 状态 | 应用 | 规则 | 释放字节 | 召回字节 |", "|---|---|---|---|---|---|");
    for (const event of session.events) {
      const time = typeof event.at === "number" ? new Date(event.at).toISOString() : "-";
      lines.push("| " + time + " | " + (event.status ?? "-") + " | " + (event.applied ? "yes" : "no") + " | " + (event.rules.join(", ") || "-") + " | " + event.freedBytes + " | " + (event.recallBytes.join(", ") || "-") + " |");
    }
    lines.push("");
  }
  return lines.join("\n");
}
