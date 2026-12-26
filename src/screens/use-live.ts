import { useCallback, useEffect, useRef, useState } from "react";
import { connectLive, type LinkStatus, type LiveConnection } from "#screens/live-connection.ts";

type Live<T> = {
  state: T;
  status: LinkStatus;
  gone: boolean;
  /** Call this with the version that an own action has produced. */
  expect: (version: number) => void;
};

/** The state of a screen: first from the page itself, then from the event stream at `url`. */
export function useLive<T extends { version: number }>(url: string, first: T): Live<T> {
  const [state, setState] = useState(first);
  const [status, setStatus] = useState<LinkStatus>("live");
  const [gone, setGone] = useState(false);
  const connection = useRef<LiveConnection | null>(null);

  useEffect(() => {
    const live = connectLive<T>(url, {
      onState: setState,
      onStatus: setStatus,
      onGone: () => {
        setGone(true);
      },
    });
    connection.current = live;
    return live.stop;
  }, [url]);

  const expect = useCallback((version: number) => {
    connection.current?.expect(version);
  }, []);

  return { state, status, gone, expect };
}
