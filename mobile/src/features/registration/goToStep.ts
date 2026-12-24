import { createContext } from "react";

/** Lets the review screen jump to a step; the wizard brings the worker back to the review afterwards. */
export const GoToStepContext = createContext<(step: number) => void>(() => undefined);
