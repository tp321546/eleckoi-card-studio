export const assistantNative = {
  async createUserMessages(prompt) {
    const { createUserMessage } = await import("@deepseek-ai/dsh-llm");
    return [createUserMessage({
      content: [{ type: "text", text: prompt }],
      source: { kind: "eleckoi-studio-assistant" },
    })];
  },
  async readText(stream, signal) {
    const { BlockAssembler } = await import("@deepseek-ai/dsh-llm");
    const assembler = new BlockAssembler();
    let streamError = "";
    for await (const chunk of stream) {
      signal.throwIfAborted();
      if (chunk && typeof chunk === "object") {
        if (chunk.type === "error") {
          streamError = String(chunk.error?.message || chunk.message || chunk.error || "上游模型流返回错误");
        } else if (chunk.error && typeof chunk.error === "object" && chunk.error.message) {
          streamError = String(chunk.error.message);
        }
      }
      assembler.push(chunk);
    }
    const blocks = assembler.blocks();
    const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("");
    if (!text.trim()) {
      if (streamError) {
        const err = new Error(streamError);
        err.status = 502;
        throw err;
      }
      const hasThinking = blocks.some((b) => b && (b.type === "thinking" || b.type === "reasoning"));
      if (hasThinking) {
        const err = new Error("模型仅输出了思考过程而未返回正文（可能触及思考/输出上限，建议调低思考等级后重试）");
        err.status = 502;
        throw err;
      }
    }
    return text;
  },
};
