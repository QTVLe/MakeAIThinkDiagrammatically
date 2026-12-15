'use strict';
// New installations get their own per-user data. Keep the extracted program
// read-only so copying it cannot also carry away a workspace or access key.
const path=require('node:path');
const base=process.env.LOCALAPPDATA;
if(!base||!path.isAbsolute(base)||base.startsWith('\\\\'))throw Error('A local user data folder is required.');
module.exports=path.join(base,'Weave','2.10-Lab');
