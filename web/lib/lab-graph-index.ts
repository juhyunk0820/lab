/**
 * Vectors live in memory only and are looked up by an id of the text they were made from. After a
 * publication only the changed texts are sent again; after a restart all of them, which costs well under a cent.
 */
export function vectorIndex<Call>(embed: (texts: string[], call: Call) => Promise<number[][]>) {
  const vectors = new Map<string, Float32Array>();
  let running: Promise<void> | null = null;
  /** The vectors of exactly these texts (id to text). One run at a time talks to the provider. */
  return async function vectorsOf(texts: Map<string, string>, call: Call): Promise<Map<string, Float32Array>> {
    const lacking = () => [...texts].filter(([id]) => !vectors.has(id));
    // The run in progress may belong to an earlier publication, so look again afterwards at what these texts lack.
    for (let missing = lacking(); missing.length; missing = lacking()) {
      if (running) { await running; continue; }
      await (running = (async () => {
        for (let at = 0; at < missing.length; at += 200) {
          const part = missing.slice(at, at + 200);
          (await embed(part.map(([, text]) => text), call)).forEach((vector, i) => vectors.set(part[i][0], Float32Array.from(vector)));
        }
        for (const id of vectors.keys()) if (!texts.has(id)) vectors.delete(id);
      })().finally(() => { running = null; }));
    }
    return new Map([...texts.keys()].map(id => [id, vectors.get(id)!]));
  };
}
