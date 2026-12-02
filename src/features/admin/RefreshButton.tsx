/**
 * 관리자 화면 공통 새로고침 버튼: 누르면 돌아가는 아이콘과 "새로고침 중"을 보여주고,
 * 끝나면 잠깐 "업데이트됨"으로 바뀐다. 너무 빨리 끝나도 눈에 보이도록 최소 0.5초 유지.
 * 만든 날: 2026-12-02
 */
import { useEffect, useRef, useState } from "react";

const MIN_SPIN_MS = 500;
const DONE_MS = 1500;

export default function RefreshButton({ onRefresh, className = "" }: { onRefresh: () => Promise<void>; className?: string }) {
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const run = async () => {
    if (state === "loading") return;
    window.clearTimeout(timer.current);
    setState("loading");
    const started = Date.now();
    try {
      await onRefresh();
    } finally {
      const wait = Math.max(0, MIN_SPIN_MS - (Date.now() - started));
      timer.current = window.setTimeout(() => {
        setState("done");
        timer.current = window.setTimeout(() => setState("idle"), DONE_MS);
      }, wait);
    }
  };

  return (
    <button className={`admin-refresh ${state} ${className}`} onClick={() => void run()} disabled={state === "loading"} aria-busy={state === "loading"}>
      <i className="admin-refresh-icon" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {state === "done" ? <path d="m5 12 5 5 9-10" /> : <><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v5h-5" /></>}
      </svg></i>
      <span role="status">{state === "loading" ? "새로고침 중" : state === "done" ? "업데이트됨" : "새로고침"}</span>
    </button>
  );
}
