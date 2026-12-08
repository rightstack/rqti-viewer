import { type ReactNode, useCallback, useRef } from "react";
import { getParagraphGroupDomTargets } from "./paragraphGroupDom";
import { ParagraphGroupLayer } from "./ParagraphGroupLayer";

export function ParagraphGroupScope({ children }: { children: ReactNode }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const getTargets = useCallback(() => getParagraphGroupDomTargets(hostRef.current), []);
  return (
    <div ref={hostRef} className="qti-ext-pg-scope" data-mqti-group-scope="">
      {children}
      <ParagraphGroupLayer hostRef={hostRef} getTargets={getTargets} />
    </div>
  );
}
