import { runAlt, type AltJob } from '../connect/alternatives';

onmessage = (e: MessageEvent<AltJob>) => { for (const x of runAlt(e.data)) postMessage(x); postMessage(null); };
