// A lab is migrated only when all of its authored control choices have engine semantics.
export const engineConceptIds=['kubectl','pods','replicasets','services','volumes','namespaces','ingress','labels','jobs','scheduling','dns-network','network-policy','rbac','troubleshooting','capstone'] as const;
export type EngineConceptId=typeof engineConceptIds[number];
export const hasEngineConcept=(id:string):id is EngineConceptId=>engineConceptIds.some(x=>x===id);
