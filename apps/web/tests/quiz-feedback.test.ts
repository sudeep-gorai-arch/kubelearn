import {expect,it,vi} from 'vitest';
import {submitQuizFeedback} from '../src/components/quiz-feedback';
it('shows local feedback immediately while keeping progression locked until the server confirms',async()=>{
 let resolve!:(correct:boolean)=>void;
 const persist=()=>new Promise<boolean>(r=>{resolve=r});
 const showLocal=vi.fn(),confirm=vi.fn();
 const submission=submitQuizFeedback(true,{showLocal,persist,confirm});
 expect(showLocal).toHaveBeenCalledWith(true);
 expect(confirm).not.toHaveBeenCalled();
 resolve(true);await submission;
 expect(confirm).toHaveBeenCalledWith(true);
});
it('uses the server verdict when it disagrees with the local result',async()=>{
 const showLocal=vi.fn(),confirm=vi.fn();
 await submitQuizFeedback(true,{showLocal,persist:async()=>false,confirm});
 expect(showLocal).toHaveBeenCalledWith(true);
 expect(confirm).toHaveBeenCalledWith(false);
});
it('keeps progression locked if saving fails',async()=>{
 const showLocal=vi.fn(),confirm=vi.fn();
 await expect(submitQuizFeedback(true,{showLocal,persist:async()=>{throw Error('offline')},confirm})).rejects.toThrow('offline');
 expect(showLocal).toHaveBeenCalledWith(true);
 expect(confirm).not.toHaveBeenCalled();
});
it('confirms guest answers locally without a network request',async()=>{
 const showLocal=vi.fn(),confirm=vi.fn();
 await submitQuizFeedback(false,{showLocal,confirm});
 expect(showLocal).toHaveBeenCalledWith(false);
 expect(confirm).toHaveBeenCalledWith(false);
});
