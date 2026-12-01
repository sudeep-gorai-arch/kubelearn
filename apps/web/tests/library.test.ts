import {expect,it} from 'vitest';
import {libraryEntries,searchLibrary,manifestTemplates,revisionQuestions} from '../src/components/library-data';
import {lessons} from '@kube/shared';
import {parseDocument} from 'yaml';
it('covers all 28 lessons with actual notes, commands, snippets and diagrams',()=>{
 expect(libraryEntries).toHaveLength(28);
 for(const e of libraryEntries){expect(e.notes.length).toBeGreaterThan(0);expect(e.command).toBeTruthy();expect(e.snippet).toBeTruthy();expect(e.components.length).toBeGreaterThan(0)}
});
it('searches by topic and content, filters stages and bookmarks',()=>{
 expect(searchLibrary('READINESS','all',false,[]).some(e=>e.id==='probes')).toBe(true);
 expect(searchLibrary('RBAC','advanced',false,[]).some(e=>e.id==='rbac')).toBe(true);
 expect(searchLibrary('','all',true,['pods']).map(e=>e.id)).toEqual(['pods']);
 expect(searchLibrary('qzx-no-match','all',false,[])).toEqual([]);
});
it('provides six parseable complete starter manifests and questions for every module',()=>{
 expect(manifestTemplates).toHaveLength(6);
 for(const t of manifestTemplates){const doc=parseDocument(t.yaml);expect(doc.errors).toHaveLength(0);expect(doc.toJS()).toMatchObject({apiVersion:expect.any(String),kind:expect.any(String),metadata:{name:expect.any(String)}})}
 for(const l of lessons)expect(revisionQuestions(l).length).toBeGreaterThan(0);
});
