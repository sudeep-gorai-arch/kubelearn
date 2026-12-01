export const duration={fast:.15,normal:.25,slow:.45,ambient:8} as const;
export const easing={out:[.16,1,.3,1],inOut:[.65,0,.35,1]} as const;
export const spring={bounce:{type:'spring',stiffness:380,damping:19},settle:{type:'spring',stiffness:260,damping:23}} as const;

export * from "./lesson";
export * from "./simulator";

export * from "./challenges";

export * from './labs';

export * from './learning-tools';
