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
    for await (const chunk of stream) {
      signal.throwIfAborted();
      assembler.push(chunk);
    }
    return assembler.blocks().filter((b) => b.type === "text").map((b) => b.text).join("");
  },
};
