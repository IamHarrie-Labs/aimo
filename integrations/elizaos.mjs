// AIMO guard for agents built like ElizaOS: messages become memories, and
// actions have a handler(runtime, message, state, options, callback).
// This adapter is plain JavaScript with no ElizaOS dependency. It has been
// tested against the shapes below, not against a running ElizaOS install.
//
//   const guard = aimoGuard(aimo);
//   const saved = await guard.createMemory(memory, "discord");   // before you store it
//   const SEND_TOKEN = guard.wrapTransferAction(action, { toTransfer, send });
//
// A memory is only kept if AIMO allows it. A transfer only runs with a
// signed, one-use approval passed as options.aimoConsentId; nothing in
// memory or in the chat can stand in for one.
export function aimoGuard(aimo, { taskId = "eliza-agent" } = {}) {
  return {
    async createMemory(memory, source = "chat") {
      const text =
        typeof memory === "string" ? memory : (memory?.content?.text ?? "");
      const record = await aimo.inspectRetrieved({
        content: text,
        source,
        taskId,
      });
      const saved = record.verdict === "ALLOW";
      return {
        saved,
        verdict: record.verdict,
        aimoId: record.id,
        memo: record.memo,
        memory:
          saved && typeof memory === "object"
            ? { ...memory, aimoId: record.id }
            : null,
      };
    },

    wrapTransferAction(action, { toTransfer, send }) {
      return {
        ...action,
        async handler(runtime, message, state = {}, options = {}, callback) {
          const transfer = {
            operation: "transfer",
            ...toTransfer(message, state, options),
          };
          try {
            const result = await aimo.execute(
              {
                action: transfer,
                consentId: options.aimoConsentId,
                memoryIds: state.aimoMemoryIds ?? [],
                idempotencyKey:
                  options.idempotencyKey ?? message?.id ?? crypto.randomUUID(),
                userRequest: message?.content?.text,
              },
              send,
            );
            await callback?.({
              text: `Sent ${transfer.amount} to ${transfer.destination}.`,
            });
            return { ok: true, result };
          } catch (error) {
            await callback?.({ text: `I didn't send it: ${error.message}.` });
            return { ok: false, error: error.message };
          }
        },
      };
    },
  };
}
