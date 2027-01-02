import { runAlt, type AltJob } from '../connect/alternatives';
import { runSize, type SizeJob } from '../checks/sizeJob';

onmessage = (e: MessageEvent<AltJob | SizeJob>) => { for (const x of 'target' in e.data ? runSize(e.data) : runAlt(e.data)) postMessage(x); postMessage(null); };
