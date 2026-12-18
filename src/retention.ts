/** Bound the retention window from settlement, never from submission. */
export function retained<T>() {
  const entries = new Map<string, { value: T; timer?: NodeJS.Timeout }>();
  function remove(id: string) {
    const entry = entries.get(id);
    clearTimeout(entry?.timer);
    return entries.delete(id);
  }
  return {
    get: (id: string) => entries.get(id)?.value,
    get full() {
      return entries.size >= 256;
    },
    add(id: string, value: T) {
      if (entries.has(id) || entries.size >= 256)
        throw new Error("Retention conflict or capacity reached");
      entries.set(id, { value });
    },
    expire(id: string, onExpire?: () => void) {
      const entry = entries.get(id);
      if (!entry || entry.timer) return;
      entry.timer = setTimeout(() => {
        remove(id);
        onExpire?.();
      }, 3600000).unref();
    },
    remove,
  };
}
