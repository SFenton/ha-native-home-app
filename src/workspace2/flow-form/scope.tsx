import { createContext, useContext, type ReactNode } from 'react';
import type { FormFlow } from '../../shared/composition/form-flow';

export interface FormFlowScope {
  flow: FormFlow;
  nodeId: string;
}
const Scope = createContext<FormFlowScope | undefined>(undefined);
export function FormFlowScopeProvider({ flow, nodeId, children }: FormFlowScope & { children: ReactNode }) {
  return <Scope.Provider value={{ flow, nodeId }}>{children}</Scope.Provider>;
}
export const useFormFlowScope = () => useContext(Scope);
