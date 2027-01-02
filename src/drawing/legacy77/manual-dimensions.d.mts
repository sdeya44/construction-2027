export type Anchor={id:string;view:string;paper:[number,number];label:string;refs:{value:number;unit:'mm'}[]}
export function manualDimension(a:Anchor,b:Anchor,axis:0|1):{value:number}
export function validateAnchor(a:Anchor):Anchor
