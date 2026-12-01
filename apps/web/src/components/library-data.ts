import {lessons,lessonGroups,type Lesson} from '@kube/shared';
import {scenes} from './visual/scenes';
export const libraryEntries=lessons.map(lesson=>{
 const group=lessonGroups.find(g=>g.lessonIds.includes(lesson.id))!;
 const scene=scenes[lesson.id];
 const notes=lesson.steps.filter(s=>s.type==='explain'||s.type==='analogy').map(s=>({title:s.title,body:s.body}));
 return {id:lesson.id,title:lesson.title,summary:lesson.summary,group:group.id,groupTitle:group.title,notes,command:scene.command,snippet:scene.yaml,components:scene.nodes.map(n=>n.label)};
});
export function searchLibrary(query:string,group:string,savedOnly:boolean,saved:readonly string[]){
 const tokens=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
 return libraryEntries.filter(e=>(group==='all'||e.group===group)&&(!savedOnly||saved.includes(e.id))&&tokens.every(t=>[e.title,e.summary,e.groupTitle,e.command,e.snippet,...e.components,...e.notes.flatMap(n=>[n.title,n.body])].join(' ').toLowerCase().includes(t)));
}
export function revisionQuestions(lesson:Lesson){return lesson.steps.filter(s=>s.type==='quiz-mcq'||s.type==='quiz-match')}
export const manifestTemplates=[
 {title:'Pod',description:'Standalone web container',yaml:`apiVersion: v1
kind: Pod
metadata:
  name: demo-pod
  labels:
    app: demo
spec:
  containers:
    - name: web
      image: nginx:1.27
      ports:
        - containerPort: 80`},
 {title:'Deployment',description:'Two replicas with resource requests and readiness',yaml:`apiVersion: apps/v1
kind: Deployment
metadata:
  name: demo-web
spec:
  replicas: 2
  selector:
    matchLabels:
      app: demo-web
  template:
    metadata:
      labels:
        app: demo-web
    spec:
      containers:
        - name: nginx
          image: nginx:1.27
          ports:
            - containerPort: 80
          resources:
            requests:
              cpu: 100m
              memory: 64Mi
            limits:
              cpu: 200m
              memory: 128Mi
          readinessProbe:
            httpGet:
              path: /
              port: 80`},
 {title:'Service',description:'ClusterIP targeting the demo-web Deployment',yaml:`apiVersion: v1
kind: Service
metadata:
  name: demo-web
spec:
  type: ClusterIP
  selector:
    app: demo-web
  ports:
    - port: 80
      targetPort: 80`},
 {title:'ConfigMap',description:'Non-sensitive application settings',yaml:`apiVersion: v1
kind: ConfigMap
metadata:
  name: demo-settings
data:
  LOG_LEVEL: info`},
 {title:'PersistentVolumeClaim',description:'Requires available matching storage or a default provisioner',yaml:`apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: demo-data
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi`},
 {title:'Job',description:'Run a one-off task',yaml:`apiVersion: batch/v1
kind: Job
metadata:
  name: demo-job
spec:
  backoffLimit: 2
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: task
          image: busybox:1.36
          command: ["echo", "hello"]`}
];
