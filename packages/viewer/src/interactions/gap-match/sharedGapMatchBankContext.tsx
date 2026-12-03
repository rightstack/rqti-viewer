import React, { createContext, useContext } from "react";

export interface SharedGapMatchBankValue {
  firstPanel: Element;
  armedChoiceId: string | null;
  setArmedChoiceId: (choiceId: string | null) => void;
  choices: React.ReactNode;
  /** 소문항이 자신의 배치를 공용 사용 횟수에 반영한다. 부모 응답은 바꾸지 않는다. */
  publishSelections: (responseId: string, selections: Record<string, string>) => void;
  subscribeSelections: (
    responseId: string,
    listener: (selections: Record<string, string>) => void
  ) => () => void;
  /** 배치에 성공하면 true. match-max를 넘기면 false. */
  assignSharedChoice: (
    responseId: string,
    gapId: string,
    choiceId: string,
    matchMax: number,
    sourceGapId?: string
  ) => boolean;
  clearSharedGap: (responseId: string, gapId: string) => void;
  isChoiceExhausted: (choiceId: string) => boolean;
}

const SharedGapMatchBankContext = createContext<SharedGapMatchBankValue | null>(null);

export function useSharedGapMatchBank(): SharedGapMatchBankValue | null {
  return useContext(SharedGapMatchBankContext);
}

export const SharedGapMatchBankProvider = SharedGapMatchBankContext.Provider;

export function GapTextPanelSlot({ element, className }: { element: Element; className: string }) {
  const bank = useSharedGapMatchBank();
  const choices = bank && element === bank.firstPanel ? bank.choices : null;
  return <div className={className}>{choices}</div>;
}
