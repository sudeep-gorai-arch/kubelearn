import {describe,it,expect} from 'vitest';
import {createCluster,execute,routeIngress} from './simulator';
describe('Phase 5 simulator edge cases',()=>{
 it('prefers exact over equally long prefix routes',()=>{
 const yaml=`apiVersion: v1
kind: Pod
metadata: {name: exact, labels: {app: exact}}
spec: {containers: [{name: web, image: nginx}]}
---
apiVersion: v1
kind: Service
metadata: {name: exact}
spec: {selector: {app: exact}, ports: [{port: 80}]}
---
apiVersion: v1
kind: Service
metadata: {name: prefix}
spec: {selector: {app: prefix}, ports: [{port: 80}]}
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata: {name: routes}
spec:
  rules:
  - host: example.test
    http:
      paths:
      - path: /app
        pathType: Prefix
        backend: {service: {name: prefix, port: {number: 80}}}
      - path: /app
        pathType: Exact
        backend: {service: {name: exact, port: {number: 80}}}
`;
 const r=execute(createCluster(),'kubectl apply -f -',yaml);
 expect(r.ok).toBe(true);
 expect(routeIngress(r.state,'example.test','/app').map(p=>p.name)).toEqual(['exact']);
 expect(routeIngress(r.state,'example.test','/app/child')).toEqual([]);
 });
 it('does not bind a claim larger than the available volume',()=>{
 const r=execute(createCluster(),'kubectl apply -f -',`apiVersion: v1
kind: PersistentVolume
metadata: {name: disk}
spec: {capacity: {storage: 999999999999998Gi}}
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata: {name: claim}
spec: {resources: {requests: {storage: 999999999999999Gi}}}
`);
 expect(r.ok).toBe(true);
 expect(r.state.objects.find(x=>x.name==='claim')?.status).toBe('Pending');
 });
});
