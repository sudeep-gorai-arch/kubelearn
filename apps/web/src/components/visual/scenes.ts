import curriculum from './curriculum.json';
export type Shape =
  | 'terminal'
  | 'store'
  | 'control'
  | 'workload'
  | 'gateway'
  | 'pod'
  | 'container'
  | 'node';
export type DiagramNode = { label: string; shape: Shape; resourceKind?: string };
export type SceneEvent = {
  node: number;
  source: number | null;
  status: string;
  body: string;
  action: string;
};
export type Scene = {
  title: string;
  nodes: DiagramNode[];
  events: SceneEvent[];
  chapters: number[][];
  command: string;
  yaml: string;
};
export const scenes = curriculum as Record<string, Scene>;
