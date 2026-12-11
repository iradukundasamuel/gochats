import { createContext, useCallback, useContext, useEffect, useRef } from "react";

// One live connection to the server. Pages subscribe to events like "typing" and "message".
const StreamCtx = createContext({ subscribe: () => () => {} });
export const useStream = () => useContext(StreamCtx);

export function StreamProvider({ children }) {
  const listeners = useRef(new Set());

  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        listeners.current.forEach((fn) => fn(data));
      } catch { /* ignore bad data */ }
    };
    return () => es.close();
  }, []);

  const subscribe = useCallback((fn) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);

  return <StreamCtx.Provider value={{ subscribe }}>{children}</StreamCtx.Provider>;
}
